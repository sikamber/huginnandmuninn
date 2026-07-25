from __future__ import annotations

from datetime import datetime, timedelta

from sqlmodel import Session, col

from database import engine
from dataaccess.base_access import ItemAccess
from dataaccess.task_access import TaskAccess
from models import RecreateRule, RecreateRuleFields, RewardFields, Task, TaskFields


class RecreateRuleAccess(ItemAccess[RecreateRule, RecreateRuleFields]):
    db_model = RecreateRule
    fields_model = RecreateRuleFields

    @classmethod
    def list(cls, *filters, active: bool | None = None) -> list[RecreateRule]:
        if active is not None:
            filters = (*filters, col(cls.db_model.active) == active)
        return super().list(*filters)

    @classmethod
    def list_due(cls) -> list[RecreateRule]:
        """Active rules whose watched task has been marked done/evaluated."""
        due = []
        for rule in cls.list(active=True):
            if not rule.task_id:
                continue
            task = TaskAccess.get(rule.task_id)
            if task and task.status in ("done", "evaluated"):
                due.append(rule)
        return due

    @classmethod
    def fire(cls, rule: RecreateRule) -> Task:
        """Create the next task instance, create its successor rule (pointing
        at the new task so the chain continues), and deactivate this one."""
        from dataaccess.gamification_access import RewardAccess

        new_task = TaskAccess.create(
            TaskFields(
                title=rule.new_title or "",
                text=rule.new_text or "",
                quest_id=rule.quest_id,
                start_time=datetime.now() + timedelta(days=rule.offset_days or 0),
                energy=rule.energy,
                context_tags=rule.context_tags,
            )
        )
        if rule.reward_resource_id or rule.reward_skill_id:
            RewardAccess.set_for_target(
                new_task.id,
                [
                    RewardFields(
                        skill_id=rule.reward_skill_id,
                        resource_id=rule.reward_resource_id,
                        amount=rule.reward_amount or 0,
                    )
                ],
            )

        cls.create(
            RecreateRuleFields(
                task_id=new_task.id,
                new_title=rule.new_title,
                new_text=rule.new_text,
                quest_id=rule.quest_id,
                offset_days=rule.offset_days,
                energy=rule.energy,
                context_tags=rule.context_tags,
                reward_resource_id=rule.reward_resource_id,
                reward_skill_id=rule.reward_skill_id,
                reward_amount=rule.reward_amount,
                overdue_penalty_resource_id=rule.overdue_penalty_resource_id,
                overdue_penalty_rate=rule.overdue_penalty_rate,
            )
        )
        cls.update(rule.id, RecreateRuleFields(active=False))
        return new_task

    @classmethod
    def overdue_penalties_due(cls, now: datetime | None = None) -> list[RecreateRule]:
        """Active rules with an overdue-penalty configured, whose watched task
        is still unfinished and past its start_time, with elapsed time since
        the last accrual."""
        now = now or datetime.now()
        due = []
        for rule in cls.list(active=True):
            if not rule.overdue_penalty_resource_id or not rule.overdue_penalty_rate:
                continue
            if not rule.task_id:
                continue
            task = TaskAccess.get(rule.task_id)
            if not task or task.status in ("done", "evaluated"):
                continue
            if task.start_time is None or task.start_time > now:
                continue
            anchor = rule.last_penalty_applied_at or task.start_time
            if anchor < now:
                due.append(rule)
        return due

    @classmethod
    def apply_overdue_penalties(cls, now: datetime | None = None) -> list[str]:
        """Apply continuous-time overdue-penalty drain for every due rule —
        same elapsed-time approach as ResourceAccess.apply_regen, safe to
        call at any frequency."""
        from dataaccess.gamification_access import RewardAccess

        now = now or datetime.now()
        lines = []
        for rule in cls.overdue_penalties_due(now):
            task = TaskAccess.get(rule.task_id)
            anchor = rule.last_penalty_applied_at or task.start_time
            elapsed_days = (now - anchor).total_seconds() / 86400
            if elapsed_days <= 0:
                continue
            amount = -(rule.overdue_penalty_rate * elapsed_days)
            with Session(engine) as session:
                applied = RewardAccess.apply_delta(
                    session, None, rule.overdue_penalty_resource_id, amount
                )
                session.commit()
            if applied is not None:
                lines.append(
                    f"{task.title}: overdue penalty {amount:.2f} to resource {rule.overdue_penalty_resource_id}"
                )
            cls.update(rule.id, RecreateRuleFields(last_penalty_applied_at=now))
        return lines
