from __future__ import annotations
from sqlalchemy import String
from sqlmodel import Field
from models.base_models import ActionableFields, ContainerStatusType, LevelType


class QuestLineFields(ActionableFields):
    status: ContainerStatusType = Field(default="active", sa_type=String)


class QuestLine(QuestLineFields, table=True):
    pass


class QuestFields(QuestLineFields):
    quest_line_id: str | None = Field(default=None, foreign_key="questline.id")
    threat_level: LevelType | None = Field(
        default=None,
        sa_type=String,
        description="How much does this item require attention/how critical would it be to miss",
    )


class Quest(QuestFields, table=True):
    pass
