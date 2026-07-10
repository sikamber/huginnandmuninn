from __future__ import annotations
from uuid import uuid4
from sqlmodel import Field
from models.base_models import ItemFields


class LogEntryFields(ItemFields):
    pass


class LogEntry(LogEntryFields, table=True):
    id: str = Field(default_factory=lambda: str(uuid4()), primary_key=True)
