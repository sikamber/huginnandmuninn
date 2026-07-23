from __future__ import annotations

from sqlalchemy import Column, String
from sqlalchemy import JSON
from sqlmodel import Field

from models import ActionableFields, LevelType


class TaskFields(ActionableFields):
    quest_id: str | None = Field(default=None, foreign_key="quest.id")
    context_tags: list[str] | None = Field(
        default=None, sa_column=Column(JSON, nullable=True)
    )
    energy: LevelType | None = Field(
        default=None,
        sa_type=String,
        description="The energy level/focus required by the item",
    )


class Task(TaskFields, table=True):
    pass
