from __future__ import annotations

from sqlmodel import Session, select

from database import engine
from models import (
    GMNote,
    InboxItem,
    Quest,
    QuestLine,
    Resource,
    Reward,
    Skill,
    SkillTree,
    Subject,
    Task,
)

# Parents before children, so re-imported rows can satisfy foreign keys
# (Task.quest_id -> Quest.id, Quest.quest_line_id -> QuestLine.id,
# Skill.skill_tree_id -> SkillTree.id, Reward -> Skill/Resource/Task).
EXPORT_MODELS = [
    QuestLine,
    Quest,
    Task,
    SkillTree,
    Skill,
    Resource,
    Reward,
    InboxItem,
    GMNote,
    Subject,
]

# Bump whenever a model change would make older exports incompatible
# (e.g. a renamed or retyped field that import would silently mishandle).
SCHEMA_VERSION = 2


class SchemaVersionError(Exception):
    pass


def export_data() -> dict:
    with Session(engine) as session:
        data: dict = {
            model.__name__: [row.model_dump(mode="json") for row in session.exec(select(model)).all()]
            for model in EXPORT_MODELS
        }
    data["schema_version"] = SCHEMA_VERSION
    return data


def import_data(data: dict) -> dict[str, int]:
    if data.get("schema_version") != SCHEMA_VERSION:
        raise SchemaVersionError(
            f"Export schema version {data.get('schema_version')!r} does not match "
            f"current version {SCHEMA_VERSION!r}"
        )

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
