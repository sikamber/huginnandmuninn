from __future__ import annotations

from datetime import date, datetime

from sqlmodel import col

from dataaccess.base_access import ItemAccess
from dataaccess.task_access import TaskAccess
from models import (
    RecurringTaskTemplate,
    RecurringTaskTemplateFields,
    RewardFields,
    Task,
    TaskFields,
)


class RecurringTaskTemplateAccess(ItemAccess[RecurringTaskTemplate, RecurringTaskTemplateFields]):
    db_model = RecurringTaskTemplate
    fields_model = RecurringTaskTemplateFields

    @classmethod
    def list(cls, *filters, active: bool | None = None) -> list[RecurringTaskTemplate]:
        if active is not None:
            filters = (*filters, col(cls.db_model.active) == active)
        return super().list(*filters)

    @classmethod
    def _gate_satisfied(cls, template: RecurringTaskTemplate) -> bool:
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
    def list_due(cls, today: date | None = None) -> list[RecurringTaskTemplate]:
        """Templates that should generate today's task: active, applicable to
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
    def generate(cls, template: RecurringTaskTemplate, today: date | None = None) -> Task:
        """Create today's instance from a template. Does not archive the
        previous instance — that's TaskFields.auto_archive's job, handled
        generically by a separate handler."""
        from dataaccess.gamification_access import RewardAccess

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
        end_time = datetime.combine(today, end_of_day) if end_of_day else None

        task = TaskAccess.create(
            TaskFields(
                title=template.title,
                text=template.text,
                quest_id=template.quest_id,
                start_time=start_time,
                end_time=end_time,
                energy=template.energy,
                context_tags=template.context_tags,
                auto_archive=True,
            )
        )
        if template.reward_resource_id or template.reward_skill_id:
            RewardAccess.set_for_target(
                task.id,
                [
                    RewardFields(
                        skill_id=template.reward_skill_id,
                        resource_id=template.reward_resource_id,
                        amount=template.reward_amount or 0,
                    )
                ],
            )

        cls.update(
            template.id,
            RecurringTaskTemplateFields(
                last_generated_date=today,
                last_created_task_id=task.id,
            ),
        )
        return task
