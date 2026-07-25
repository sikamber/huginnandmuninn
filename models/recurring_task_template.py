from __future__ import annotations

from datetime import date, time
from typing import Literal

from sqlalchemy import JSON, Column, String
from sqlmodel import Field

from models.base_models import ItemFields, LevelType

ThresholdOperator = Literal["gte", "lt"]


class RecurringTaskTemplateFields(ItemFields):
    # Every field is optional-with-default (even ones that are conceptually
    # required, like quest_id) so the generic _patch() helper in main.py —
    # which drops None kwargs before constructing a patch — can build partial
    # updates. "Required at creation" is enforced by the create tool/endpoint
    # signature, not by this model (same pattern as TimeEventFields).
    quest_id: str | None = Field(default=None, foreign_key="quest.id")
    active: bool = Field(default=True)
    active_weekdays: bool = Field(default=True)
    active_weekends: bool = Field(default=True)

    # Day-invariant schedule (the common case). Weekend fields below only
    # override these when set — most templates don't need to set them.
    start_time_of_day: time | None = None
    end_time_of_day: time | None = None
    weekend_start_time_of_day: time | None = None
    weekend_end_time_of_day: time | None = None

    energy: LevelType | None = Field(default=None, sa_type=String)
    context_tags: list[str] | None = Field(
        default=None, sa_column=Column(JSON, nullable=True)
    )

    reward_resource_id: str | None = Field(default=None, foreign_key="resource.id")
    reward_skill_id: str | None = Field(default=None, foreign_key="skill.id")
    reward_amount: float | None = None

    # Gate: only materialize today's task if this comparison holds (or if
    # threshold_resource_id is unset, always materialize). Two templates with
    # complementary gates express an if/else without a general condition engine.
    threshold_resource_id: str | None = Field(default=None, foreign_key="resource.id")
    threshold_operator: ThresholdOperator | None = Field(default=None, sa_type=String)
    threshold_value: float | None = None

    # Idempotency stamp + pointer to the current live instance — same pattern
    # as TimeEvent.triggered_at / Resource.last_regen_at.
    last_generated_date: date | None = None
    last_created_task_id: str | None = None


class RecurringTaskTemplate(RecurringTaskTemplateFields, table=True):
    pass
