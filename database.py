import os
import sqlite3

from sqlmodel import SQLModel, create_engine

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


def _run_migrations():
    conn = sqlite3.connect(db_path)
    for table, column, definition in _MIGRATIONS:
        cols = [row[1] for row in conn.execute(f"PRAGMA table_info({table})").fetchall()]
        if column not in cols:
            conn.execute(f"ALTER TABLE {table} ADD COLUMN {column} {definition}")
            backfill = _BACKFILLS.get((table, column))
            if backfill:
                conn.execute(backfill)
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
