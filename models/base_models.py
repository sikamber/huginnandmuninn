from datetime import datetime
from typing import Literal
from uuid import uuid4
from sqlalchemy import String
from sqlmodel import SQLModel, Field

LevelType = Literal["low", "medium", "high"]
LEVEL_ORDER: dict[str | None, int] = {"low": 0, "medium": 1, "high": 2, None: 1}
StatusType = Literal["available", "active", "tracked", "done", "evaluated"]


class ItemFields(SQLModel):
    id: str = Field(default_factory=lambda: str(uuid4()), primary_key=True)
    title: str = ""
    text: str = ""
    created_at: datetime = Field(default_factory=datetime.now)
    updated_at: datetime = Field(default_factory=datetime.now)


class ActionableFields(ItemFields):
    status: StatusType = Field(default="active", sa_type=String)
    completed_at: datetime | None = None
    deadline: datetime | None = Field(
        default=None,
        description="Userfacing deadline. Other important dates/points of awareness go in the GM review notes",
    )
    threat_level: LevelType | None = Field(
        default=None,
        sa_type=String,
        description="How much does this item require attention/how critical would it be to miss",
    )
    energy: LevelType | None = Field(
        default=None,
        sa_type=String,
        description="The energy level/focus required by the item",
    )
    size: int | None = Field(default=None, description="Fibonacci size")
    start_time: datetime | None = Field(
        default=None,
        description="When this item becomes relevant/actionable. Defaults to start of day (00:00) unless a specific time is needed",
    )
    prerequisite_id: str | None = None
    user_review_flag: bool | None = Field(
        default=None, description="True when item needs user review"
    )
    user_review_text: str | None = Field(
        default=None, description="Text for the user when reviewing"
    )
    last_user_review: datetime = Field(
        default_factory=datetime.now,
        description="Timestamp for last time user reviewed item. Initial value is creation date.",
    )

    @property
    def threat_level_sortable(self) -> int:
        return LEVEL_ORDER[self.threat_level]
