from __future__ import annotations

from datetime import date, time

from sqlalchemy import String
from sqlmodel import Field

from models.base_models import ItemFields
from models.recurring_task_template import ThresholdOperator


class RecurringTimeEventTemplateFields(ItemFields):
    # All fields optional-with-default — same _patch()-compatibility reason
    # as RecurringTaskTemplateFields. "Required at creation" (start/end time
    # of day) is enforced by the create tool/endpoint signature.
    active: bool = Field(default=True)
    active_weekdays: bool = Field(default=True)
    active_weekends: bool = Field(default=True)

    # Day-invariant schedule (the common case). Weekend fields below only
    # override these when set. If end_time_of_day <= start_time_of_day, the
    # generated event wraps to the next calendar day (e.g. sleep 23:00→07:00).
    start_time_of_day: time | None = None
    end_time_of_day: time | None = None
    weekend_start_time_of_day: time | None = None
    weekend_end_time_of_day: time | None = None

    resource_id: str | None = Field(default=None, foreign_key="resource.id")
    resource_amount: float | None = None

    # Gate: only materialize today's event if this comparison holds (or if
    # threshold_resource_id is unset, always materialize) — same mechanism
    # as RecurringTaskTemplateFields.
    threshold_resource_id: str | None = Field(default=None, foreign_key="resource.id")
    threshold_operator: ThresholdOperator | None = Field(default=None, sa_type=String)
    threshold_value: float | None = None

    # Idempotency stamp + pointer to the current live instance.
    last_generated_date: date | None = None
    last_created_time_event_id: str | None = None


class RecurringTimeEventTemplate(RecurringTimeEventTemplateFields, table=True):
    pass
