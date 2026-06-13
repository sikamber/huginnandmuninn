from __future__ import annotations
from uuid import uuid4
from sqlmodel import Field
from models.base_models import ActionableFields


class QuestLineFields(ActionableFields):
    deadline_type: str | None = None


class QuestLine(QuestLineFields, table=True):
    id: str = Field(default_factory=lambda: str(uuid4()), primary_key=True)


class QuestFields(QuestLineFields):
    quest_line_id: str | None = Field(default=None, foreign_key="questline.id")


class Quest(QuestFields, table=True):
    id: str = Field(default_factory=lambda: str(uuid4()), primary_key=True)
