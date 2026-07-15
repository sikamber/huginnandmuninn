from __future__ import annotations
from models.base_models import ItemFields


class LogEntryFields(ItemFields):
    pass


class LogEntry(LogEntryFields, table=True):
    pass
