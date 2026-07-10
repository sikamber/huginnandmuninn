from __future__ import annotations
from models import LogEntry, LogEntryFields
from dataaccess import ItemAccess


class LogEntryAccess(ItemAccess[LogEntry, LogEntryFields]):
    db_model = LogEntry
    fields_model = LogEntryFields

    @classmethod
    def write(cls, title: str, text: str = "") -> LogEntry:
        return cls.create(LogEntryFields(title=title, text=text))
