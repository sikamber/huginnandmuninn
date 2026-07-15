from typing import Literal

from sqlalchemy import String
from sqlmodel import Field

from models.base_models import ItemFields

InboxStatusType = Literal["unprocessed", "processed", "deferred"]


class InboxItemFields(ItemFields):
    status: InboxStatusType = Field(default="unprocessed", sa_type=String)


class InboxItem(InboxItemFields, table=True):
    pass
