from __future__ import annotations

from datetime import datetime

from sqlmodel import Field

from models.base_models import ItemFields


class TimeEventFields(ItemFields):
    # Optional at the Fields-model level (not enforced by SQLModel/DB) so the
    # generic _patch() helper in main.py — which drops None kwargs before
    # constructing a patch — can build a partial update that only touches
    # fields actually sent. Both are required in practice: enforced by
    # create_time_event's non-optional parameters, not by this model.
    start_time: datetime | None = None
    end_time: datetime | None = None
    resource_id: str | None = Field(default=None, foreign_key="resource.id")
    resource_amount: float | None = Field(
        default=None,
        description="Resource delta applied once start_time passes. Only meaningful together with resource_id.",
    )
    triggered_at: datetime | None = Field(
        default=None,
        description="Set once the resource delta has been applied — never re-applied after that.",
    )
    archived: bool = Field(
        default=False,
        description="Hides the item from default views without deleting it",
    )
    auto_archive: bool = Field(
        default=False,
        description="Archive this event once its end_time has fully passed. Off by default "
        "for one-off manually-created events — only recurring-template-generated instances set it.",
    )


class TimeEvent(TimeEventFields, table=True):
    pass
