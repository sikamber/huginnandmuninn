from __future__ import annotations
from datetime import date
from typing import Literal
from uuid import uuid4
from sqlmodel import Field

# from database import engine
from .base import ItemFields, ItemStore

GMNoteTrigger = Literal["time", "mark_done", "review"]
GMNoteType = Literal["regularcheckin", "recurring", "other"]


class GMNoteFields(ItemFields):
    target_id: str | None = Field(default=None)
    trigger_type: GMNoteTrigger | None = None
    note_type: GMNoteType | None = None
    is_active: bool = True
    trigger_date: date | None = None


class GMNote(GMNoteFields, table=True):
    id: str = Field(default_factory=lambda: str(uuid4()), primary_key=True)

    field_class = GMNoteFields


class GMNoteStore(ItemStore[GMNote, GMNoteFields]):
    pass

    # def _process_update_fields(self, fields: dict[str, Any], db_item: GMNote) -> None:
    #     """If task is marked completed, set completed_at
    #     (Called as part of (inherited) update method)"""
