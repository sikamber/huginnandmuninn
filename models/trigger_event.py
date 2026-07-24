from __future__ import annotations

from sqlmodel import Field

from models.base_models import ItemFields


class TriggerEventFields(ItemFields):
    active: bool = Field(
        default=True, description="Whether this trigger event is currently available to fire"
    )
    archived: bool = Field(
        default=False,
        description="Hides the item from default views without deleting it",
    )


class TriggerEvent(TriggerEventFields, table=True):
    pass
