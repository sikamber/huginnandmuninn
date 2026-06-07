from __future__ import annotations

from datetime import date, datetime
from uuid import uuid4
from typing import Any

from sqlalchemy import Column
from sqlalchemy import JSON
from sqlmodel import Field, Session, col, select

from database import engine
from models import ActionableFields
from dataaccess import ActionableAccess


class TaskFields(ActionableFields):
    quest_id: str | None = Field(default=None, foreign_key="quest.id")


class Task(TaskFields, table=True):
    id: str = Field(default_factory=lambda: str(uuid4()), primary_key=True)
    context_tags: list[str] | None = Field(
        default=None, sa_column=Column(JSON, nullable=True)
    )


