from __future__ import annotations

from datetime import datetime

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
    end_time: datetime | None = Field(
        default=None,
        description="When this timed task ends. Only meaningful set together with "
        "start_time — together they mark the task as a scheduled event on the daily schedule.",
    )


class Task(TaskFields, table=True):
    pass
