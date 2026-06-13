from __future__ import annotations
from uuid import uuid4
from sqlmodel import Field
from models.base_models import ItemFields


class SubjectFields(ItemFields):
    summary: str | None = None
    state: str = "open"


class Subject(SubjectFields, table=True):
    id: str = Field(default_factory=lambda: str(uuid4()), primary_key=True)
