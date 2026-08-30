import os
import sqlite3

from sqlmodel import SQLModel, create_engine

# Pure math module with no DB imports of its own, so this can't cycle back.
from gamification import SKILL_LEVEL_BASE, TREE_LEVEL_BASE, level_for_xp

db_path = os.environ.get("DATABASE_PATH", "app.db")
engine = create_engine(f"sqlite:///{db_path}")


_MIGRATIONS = [
    ("resource", "active", "BOOLEAN NOT NULL DEFAULT 1"),
    ("resource", "resource_group", "VARCHAR"),
    ("resource", "maximum", "FLOAT NOT NULL DEFAULT 100"),
    ("resource", "positive", "BOOLEAN NOT NULL DEFAULT 1"),
    ("aicall", "tool_events", "VARCHAR NOT NULL DEFAULT ''"),
    ("task", "archived", "BOOLEAN NOT NULL DEFAULT 0"),
    ("quest", "archived", "BOOLEAN NOT NULL DEFAULT 0"),
    ("questline", "archived", "BOOLEAN NOT NULL DEFAULT 0"),
    ("task", "end_time", "DATETIME"),
    ("task", "auto_archive", "BOOLEAN NOT NULL DEFAULT 0"),
    ("timeevent", "archived", "BOOLEAN NOT NULL DEFAULT 0"),
    ("timeevent", "auto_archive", "BOOLEAN NOT NULL DEFAULT 0"),
    ("skilltree", "character_class_id", "VARCHAR"),
    # Deliberately nullable despite the models declaring int: NULL is how
    # _stamp_existing_level_watermarks recognises a row that predates the column.
    ("skill", "acknowledged_level", "INTEGER"),
    ("skilltree", "acknowledged_level", "INTEGER"),
]

_BACKFILLS = {
    ("resource", "maximum"): "UPDATE resource SET maximum = default_amount WHERE default_amount IS NOT NULL",
}

_DROPPED_COLUMNS = [
    ("questline", "deadline_type"),
    ("quest", "deadline_type"),
    ("task", "threat_level"),
    ("quest", "energy"),
    ("questline", "energy"),
    ("questline", "threat_level"),
]

_RENAMED_COLUMNS = [
    ("task", "defer_until", "start_time"),
    ("quest", "defer_until", "start_time"),
    ("questline", "defer_until", "start_time"),
]

# Quest/quest-line can no longer be "tracked" (tracked is task-only) — clamp any
# existing rows down to "active" rather than leaving now-invalid data in place.
_STATUS_CLAMPS = [
    ("quest", "tracked", "active"),
    ("questline", "tracked", "active"),
]


def _stamp_existing_level_watermarks(conn: sqlite3.Connection) -> None:
    """`acknowledged_level` is a watermark — a level-up is pending whenever the
    computed level rises above it. Rows created from here on start at level 0
    with 0 XP, so the model default of 0 is already right for them. Rows that
    predate the column already have XP, though, and would otherwise present a
    backlog of level-ups the user has long since lived through. Stamp those at
    their current level exactly once; NULL is what marks a row as never stamped,
    which is why the migration adds the column nullable."""
    for skill_id, xp in conn.execute(
        "SELECT id, xp FROM skill WHERE acknowledged_level IS NULL"
    ).fetchall():
        conn.execute(
            "UPDATE skill SET acknowledged_level = ? WHERE id = ?",
            (level_for_xp(xp, SKILL_LEVEL_BASE), skill_id),
        )
    for tree_id, total_xp in conn.execute(
        "SELECT t.id, COALESCE(SUM(s.xp), 0) FROM skilltree t "
        "LEFT JOIN skill s ON s.skill_tree_id = t.id "
        "WHERE t.acknowledged_level IS NULL GROUP BY t.id"
    ).fetchall():
        conn.execute(
            "UPDATE skilltree SET acknowledged_level = ? WHERE id = ?",
            (level_for_xp(total_xp, TREE_LEVEL_BASE), tree_id),
        )
    # characterclass arrives as a whole new table, so it has no rows predating
    # its own column and nothing to stamp.


def _run_migrations():
    conn = sqlite3.connect(db_path)
    for table, column, definition in _MIGRATIONS:
        cols = [row[1] for row in conn.execute(f"PRAGMA table_info({table})").fetchall()]
        if column not in cols:
            conn.execute(f"ALTER TABLE {table} ADD COLUMN {column} {definition}")
            backfill = _BACKFILLS.get((table, column))
            if backfill:
                conn.execute(backfill)
    _stamp_existing_level_watermarks(conn)
    for table, old_column, new_column in _RENAMED_COLUMNS:
        cols = [row[1] for row in conn.execute(f"PRAGMA table_info({table})").fetchall()]
        if old_column in cols and new_column not in cols:
            conn.execute(f"ALTER TABLE {table} RENAME COLUMN {old_column} TO {new_column}")
    for table, from_status, to_status in _STATUS_CLAMPS:
        conn.execute(f"UPDATE {table} SET status = ? WHERE status = ?", (to_status, from_status))
    for table, column in _DROPPED_COLUMNS:
        cols = [row[1] for row in conn.execute(f"PRAGMA table_info({table})").fetchall()]
        if column in cols:
            conn.execute(f"ALTER TABLE {table} DROP COLUMN {column}")
    conn.commit()
    conn.close()


def create_tables():
    SQLModel.metadata.create_all(engine)
    _run_migrations()
