from typing import Literal
from uuid import uuid4

from sqlalchemy import String
from sqlmodel import Field

from models.base_models import ItemFields

InboxStatusType = Literal["unprocessed", "processed", "deferred"]


class InboxItemFields(ItemFields):
    status: InboxStatusType = Field(default="unprocessed", sa_type=String)


class InboxItem(InboxItemFields, table=True):
    id: str = Field(default_factory=lambda: str(uuid4()), primary_key=True)
