from __future__ import annotations

from sqlalchemy import Column
from sqlalchemy import JSON
from sqlmodel import Field

from models import ActionableFields


class TaskFields(ActionableFields):
    quest_id: str | None = Field(default=None, foreign_key="quest.id")
    context_tags: list[str] | None = Field(
        default=None, sa_column=Column(JSON, nullable=True)
    )


class Task(TaskFields, table=True):
    pass
