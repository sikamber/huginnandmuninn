from __future__ import annotations
from sqlmodel import col
from models import InboxItem, InboxItemFields
from dataaccess import ItemAccess


def inbox_sort(inbox_item: InboxItemFields) -> tuple:
    return (
        not inbox_item.text.startswith("!"),
        inbox_item.status == "deferred",
        inbox_item.created_at,
    )


class InboxAccess(ItemAccess[InboxItem, InboxItemFields]):
    db_model = InboxItem
    fields_model = InboxItemFields

    @classmethod
    def list_unprocessed(cls) -> list[InboxItem]:
        """Return unprocessed inbox items, starting with the critical ones and ending with
        the deferred ones"""
        items = cls.list(col(InboxItem.status).in_(["unprocessed", "deferred"]))
        items.sort(key=inbox_sort)
        return items

    @classmethod
    def get_next(cls) -> InboxItem | None:
        items = cls.list_unprocessed()
        return items[0] if items else None
