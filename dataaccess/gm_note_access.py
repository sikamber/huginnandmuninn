from __future__ import annotations
from datetime import date
from sqlmodel import col

from models import GMNote, GMNoteFields
from dataaccess import ItemAccess


class GMNoteAccess(ItemAccess[GMNote, GMNoteFields]):
    store_model = GMNote
    fields_model = GMNoteFields
    default_filters = (col(GMNote.is_active),)

    @classmethod
    def list_time_triggered(cls) -> list[GMNote]:
        return cls.list(
            col(GMNote.trigger_date) <= date.today(),
        )
