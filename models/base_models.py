from datetime import date, datetime
from typing import Literal, Any
from sqlmodel import SQLModel, Field, Session

LevelType = Literal["low", "medium", "high"]
StatusType = Literal["available", "active", "tracked", "done", "evaluated"]


class ItemFields(SQLModel):
    title: str = ""
    description: str = ""
    created_at: datetime = datetime.now()
    updated_at: datetime = datetime.now()


class ActionableFields(ItemFields):
    status: StatusType = "active"
    completed_at: datetime | None = None
    deadline: datetime | None = Field(
        default=None,
        description="Userfacing deadline. Other important dates/points of awareness go in the GM review notes",
    )
    threat_level: LevelType | None = Field(
        default=None,
        description="How much does this item require attention/how critical would it be to miss",
    )
    energy: LevelType | None = Field(
        default=None, description="The energy level/focus required by the item"
    )
    size: int | None = Field(default=None, description="Fibonacci size")
    defer_until: datetime | None = Field(
        default=None,
        description="For hiding a task/item until it is relevant. Use 3 AM as time unless specific time is needed",
    )
    prerequisite_id: str | None = None
    user_review_flag: bool | None = Field(
        default=None, description="True when item needs user review"
    )
    user_review_text: str | None = Field(
        default=None, description="Text for the user when reviewing"
    )
    last_user_review: date = Field(
        default=datetime.now(),
        description="Timestamp for last time user reviewed item. Initial value is creation date.",
    )
