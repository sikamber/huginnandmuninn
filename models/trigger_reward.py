from __future__ import annotations

from sqlmodel import Field

from models.base_models import ItemFields


class TriggerRewardFields(ItemFields):
    trigger_event_id: str = Field(foreign_key="triggerevent.id")
    skill_id: str | None = Field(default=None, foreign_key="skill.id")
    resource_id: str | None = Field(default=None, foreign_key="resource.id")
    amount: float = 0


class TriggerReward(TriggerRewardFields, table=True):
    pass
