from __future__ import annotations
from models.base_models import ItemFields


class SubjectFields(ItemFields):
    summary: str | None = None
    state: str = "open"


class Subject(SubjectFields, table=True):
    pass
