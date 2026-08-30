from __future__ import annotations

from typing import Callable

from sqlmodel import Session, select

from database import engine
from models import (
    AICall,
    CharacterClass,
    GMNote,
    InboxItem,
    LogEntry,
    Quest,
    QuestLine,
    RecreateRule,
    RecurringTaskTemplate,
    RecurringTimeEventTemplate,
    Resource,
    Reward,
    Skill,
    SkillTree,
    Subject,
    Task,
    TimeEvent,
    TriggerEvent,
    TriggerReward,
)

# Parents before children, so re-imported rows can satisfy foreign keys
# (Task.quest_id -> Quest.id, Quest.quest_line_id -> QuestLine.id,
# SkillTree.character_class_id -> CharacterClass.id,
# Skill.skill_tree_id -> SkillTree.id, Reward -> Skill/Resource/Task,
# TimeEvent.resource_id -> Resource.id, TriggerReward -> TriggerEvent/Skill/Resource,
# RecurringTaskTemplate -> Quest/Resource/Skill, RecreateRule -> Task/Quest/Resource/Skill,
# RecurringTimeEventTemplate -> Resource).
EXPORT_MODELS = [
    QuestLine,
    Quest,
    Task,
    CharacterClass,
    SkillTree,
    Skill,
    Resource,
    Reward,
    InboxItem,
    GMNote,
    Subject,
    TimeEvent,
    TriggerEvent,
    TriggerReward,
    RecurringTaskTemplate,
    RecreateRule,
    RecurringTimeEventTemplate,
    AICall,
    LogEntry,
]

# Bump whenever a model change would make older exports incompatible
# (e.g. a renamed or retyped field that import would silently mishandle),
# and add a migration step below to translate the old shape forward.
SCHEMA_VERSION = 6

# Oldest export version _migrate() can still translate up to SCHEMA_VERSION.
MIN_SUPPORTED_SCHEMA_VERSION = 1


class SchemaVersionError(Exception):
    pass


def _migrate_v1_to_v2(data: dict) -> None:
    """v2 added SkillTree/Skill/Resource/Reward to the export. A v1 export
    simply doesn't have those keys, which import_data already treats as
    "no rows" via dict.get(name, []) — nothing to translate."""


def _migrate_v2_to_v3(data: dict) -> None:
    """v3: ActionableFields.defer_until was renamed to start_time (same
    datetime semantics), and QuestLine.deadline_type was removed outright."""
    for model_name in ("QuestLine", "Quest", "Task"):
        for record in data.get(model_name, []):
            if "defer_until" in record:
                defer_until = record.pop("defer_until")
                record.setdefault("start_time", defer_until)
    for record in data.get("QuestLine", []):
        record.pop("deadline_type", None)


def _migrate_v3_to_v4(data: dict) -> None:
    """v4: threat_level moved off Task and QuestLine (now Quest-only) - dropped
    outright from old Task/QuestLine rows, lossy, same precedent as the v2->v3
    deadline_type drop. energy moved off Quest/QuestLine (now Task-only) - also
    dropped outright from old rows. Quest/QuestLine can no longer be "tracked" -
    clamp any such status to "active", mirroring the live-DB clamp in database.py
    so an imported old export lands in the same state an upgraded live DB would."""
    for record in data.get("Task", []):
        record.pop("threat_level", None)
    for record in data.get("QuestLine", []):
        record.pop("threat_level", None)
    for model_name in ("Quest", "QuestLine"):
        for record in data.get(model_name, []):
            record.pop("energy", None)
            if record.get("status") == "tracked":
                record["status"] = "active"


def _migrate_v4_to_v5(data: dict) -> None:
    """v5 added TimeEvent, TriggerEvent, TriggerReward, RecurringTaskTemplate,
    RecreateRule, RecurringTimeEventTemplate, AICall, and LogEntry to the export.
    An older export simply doesn't have those keys, which import_data already
    treats as "no rows" via dict.get(name, []) — nothing to translate."""


def _migrate_v5_to_v6(data: dict) -> None:
    """v6 added CharacterClass, plus a nullable SkillTree.character_class_id.
    An older export has neither — the missing model key is already treated as
    "no rows" via dict.get(name, []), and the missing column defaults to None,
    which lands those trees in the unclassed bucket. Nothing to translate."""


# Keyed by the version being migrated *from* (e.g. 2 -> the shape at 3).
_MIGRATIONS: dict[int, Callable[[dict], None]] = {
    1: _migrate_v1_to_v2,
    2: _migrate_v2_to_v3,
    3: _migrate_v3_to_v4,
    4: _migrate_v4_to_v5,
    5: _migrate_v5_to_v6,
}


def _migrate(data: dict) -> dict:
    version = data.get("schema_version")
    if not isinstance(version, int) or not (MIN_SUPPORTED_SCHEMA_VERSION <= version <= SCHEMA_VERSION):
        raise SchemaVersionError(
            f"Export schema version {data.get('schema_version')!r} is not supported "
            f"(supported: {MIN_SUPPORTED_SCHEMA_VERSION}-{SCHEMA_VERSION})"
        )
    while version < SCHEMA_VERSION:
        _MIGRATIONS[version](data)
        version += 1
    return data


def export_data() -> dict:
    with Session(engine) as session:
        data: dict = {
            model.__name__: [row.model_dump(mode="json") for row in session.exec(select(model)).all()]
            for model in EXPORT_MODELS
        }
    data["schema_version"] = SCHEMA_VERSION
    return data


def import_data(data: dict) -> dict[str, int]:
    data = _migrate(data)

    # Build all model instances up front so invalid records raise before anything is deleted.
    # model_validate (rather than the constructor) runs full pydantic validation,
    # which is needed to parse JSON strings back into datetime/date fields.
    objects = {
        model: [model.model_validate(record) for record in data.get(model.__name__, [])]
        for model in EXPORT_MODELS
    }

    with Session(engine) as session:
        for model in reversed(EXPORT_MODELS):
            for row in session.exec(select(model)).all():
                session.delete(row)
        for model in EXPORT_MODELS:
            for item in objects[model]:
                session.add(item)
        session.commit()

    return {model.__name__: len(items) for model, items in objects.items()}
