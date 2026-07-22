from __future__ import annotations
from datetime import date
from sqlmodel import col

from models import GMNote, GMNoteFields
from dataaccess import ItemAccess


class GMNoteAccess(ItemAccess[GMNote, GMNoteFields]):
    db_model = GMNote
    fields_model = GMNoteFields
    default_filters = (col(GMNote.is_active),)

    @classmethod
    def list_time_triggered(cls) -> list[GMNote]:
        return cls.list(
            col(GMNote.trigger_type) == "time",
            col(GMNote.trigger_date) <= date.today(),
        )

    @classmethod
    def list_notes_for_item(cls, item_id: str) -> list[GMNote]:
        return cls.list(col(GMNote.target_id) == item_id)

    @classmethod
    def description(cls, note: GMNote) -> str:
        lines = [f"{note.id} - {note.title} (type={note.note_type}, trigger={note.trigger_type})"]
        if note.text:
            lines.append(f"  {note.text}")
        if note.trigger_date:
            lines.append(f"  trigger_date: {note.trigger_date}")
        return "\n".join(lines)
