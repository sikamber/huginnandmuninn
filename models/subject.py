from __future__ import annotations
from typing import Literal
from sqlalchemy import String
from sqlmodel import Field
from models.base_models import ItemFields

SubjectStateType = Literal["open", "closed"]


class SubjectFields(ItemFields):
    summary: str | None = None
    state: SubjectStateType = Field(default="open", sa_type=String)


class Subject(SubjectFields, table=True):
    pass
