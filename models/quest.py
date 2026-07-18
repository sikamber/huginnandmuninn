from __future__ import annotations
from sqlmodel import Field
from models.base_models import ActionableFields


class QuestLineFields(ActionableFields):
    pass


class QuestLine(QuestLineFields, table=True):
    pass


class QuestFields(QuestLineFields):
    quest_line_id: str | None = Field(default=None, foreign_key="questline.id")


class Quest(QuestFields, table=True):
    pass
