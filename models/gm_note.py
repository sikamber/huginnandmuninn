from __future__ import annotations
from datetime import date
from typing import Literal
from sqlalchemy import String
from sqlmodel import Field

from models import ItemFields

GMNoteTrigger = Literal["time", "mark_done", "review"]
GMNoteType = Literal["regularcheckin", "recurring", "other"]


class GMNoteFields(ItemFields):
    target_id: str | None = Field(default=None)
    trigger_type: GMNoteTrigger | None = Field(default=None, sa_type=String)
    note_type: GMNoteType | None = Field(default=None, sa_type=String)
    is_active: bool = True
    trigger_date: date | None = None


class GMNote(GMNoteFields, table=True):
    # Narrowed: rows always have a target; nullable on the fields model only for patch construction
    target_id: str  # pyright: ignore[reportIncompatibleVariableOverride, reportGeneralTypeIssues]
