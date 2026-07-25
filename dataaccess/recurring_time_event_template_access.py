from __future__ import annotations

from datetime import date, datetime, timedelta

from sqlmodel import col

from dataaccess.base_access import ItemAccess
from dataaccess.time_event_access import TimeEventAccess
from models import (
    RecurringTimeEventTemplate,
    RecurringTimeEventTemplateFields,
    TimeEvent,
    TimeEventFields,
)


class RecurringTimeEventTemplateAccess(
    ItemAccess[RecurringTimeEventTemplate, RecurringTimeEventTemplateFields]
):
    db_model = RecurringTimeEventTemplate
    fields_model = RecurringTimeEventTemplateFields

    @classmethod
    def list(cls, *filters, active: bool | None = None) -> list[RecurringTimeEventTemplate]:
        if active is not None:
            filters = (*filters, col(cls.db_model.active) == active)
        return super().list(*filters)

    @classmethod
    def _gate_satisfied(cls, template: RecurringTimeEventTemplate) -> bool:
        if not template.threshold_resource_id or not template.threshold_operator:
            return True
        from dataaccess.gamification_access import ResourceAccess

        resource = ResourceAccess.get(template.threshold_resource_id)
        if not resource:
            return False
        threshold = template.threshold_value or 0
        if template.threshold_operator == "gte":
            return resource.amount >= threshold
        return resource.amount < threshold

    @classmethod
    def list_due(cls, today: date | None = None) -> list[RecurringTimeEventTemplate]:
        """Templates that should generate today's event: active, applicable to
        today's day-type, gate condition (if any) currently satisfied, and not
        already generated today."""
        today = today or date.today()
        is_weekend = today.weekday() >= 5
        due = []
        for template in cls.list(active=True):
            if template.last_generated_date == today:
                continue
            if is_weekend and not template.active_weekends:
                continue
            if not is_weekend and not template.active_weekdays:
                continue
            if not cls._gate_satisfied(template):
                continue
            due.append(template)
        return due

    @classmethod
    def generate(
        cls, template: RecurringTimeEventTemplate, today: date | None = None
    ) -> TimeEvent:
        """Create today's instance from a template. Does not archive the
        previous instance — that's TimeEventFields.auto_archive's job,
        handled generically by AutoArchiveHandler."""
        today = today or date.today()
        is_weekend = today.weekday() >= 5
        start_of_day = (
            template.weekend_start_time_of_day
            if is_weekend and template.weekend_start_time_of_day
            else template.start_time_of_day
        )
        end_of_day = (
            template.weekend_end_time_of_day
            if is_weekend and template.weekend_end_time_of_day
            else template.end_time_of_day
        )

        start_time = datetime.combine(today, start_of_day) if start_of_day else None
        end_time = None
        if end_of_day:
            end_day = today
            # Overnight wraparound: end-of-day <= start-of-day means the event
            # ends the following calendar day (e.g. sleep 23:00 -> 07:00).
            if start_of_day and end_of_day <= start_of_day:
                end_day = today + timedelta(days=1)
            end_time = datetime.combine(end_day, end_of_day)

        event = TimeEventAccess.create(
            TimeEventFields(
                title=template.title,
                text=template.text,
                start_time=start_time,
                end_time=end_time,
                resource_id=template.resource_id,
                resource_amount=template.resource_amount,
                auto_archive=True,
            )
        )

        cls.update(
            template.id,
            RecurringTimeEventTemplateFields(
                last_generated_date=today,
                last_created_time_event_id=event.id,
            ),
        )
        return event
