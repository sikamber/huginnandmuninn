from __future__ import annotations
from datetime import date, datetime

from sqlmodel import Session, col, select

from database import engine
from gamification import regen_amount
from models import (
    Resource,
    ResourceFields,
    Reward,
    RewardFields,
    Skill,
    SkillFields,
    SkillTree,
    SkillTreeFields,
)
from dataaccess.base_access import ItemAccess


class SkillTreeAccess(ItemAccess[SkillTree, SkillTreeFields]):
    db_model = SkillTree
    fields_model = SkillTreeFields


class SkillAccess(ItemAccess[Skill, SkillFields]):
    db_model = Skill
    fields_model = SkillFields


class ResourceAccess(ItemAccess[Resource, ResourceFields]):
    db_model = Resource
    fields_model = ResourceFields

    @classmethod
    def list(
        cls,
        *filters,
        active: bool | None = None,
        resource_group: str | None = None,
    ) -> list[Resource]:
        if active is not None:
            filters = (*filters, col(cls.db_model.active) == active)
        if resource_group is not None:
            filters = (*filters, col(cls.db_model.resource_group) == resource_group)
        return super().list(*filters)

    @classmethod
    def spend(cls, resource_id: str, amount: float) -> Resource:
        if amount <= 0:
            raise ValueError("Spend amount must be positive")
        with Session(engine) as session:
            resource = session.get(Resource, resource_id)
            if not resource:
                raise ValueError("Resource not found")
            if amount > resource.amount:
                raise ValueError(
                    f"Insufficient {resource.title}: have {resource.amount}, need {amount}"
                )
            resource.amount -= amount
            resource.updated_at = datetime.now()
            session.add(resource)
            session.commit()
            session.refresh(resource)
            return resource

    @classmethod
    def apply_daily_regen(cls, today: date | None = None) -> list[str]:
        """Apply automatic decay/replenishment for all days elapsed since each
        resource's last adjustment. Same-day re-runs are no-ops; multi-day gaps
        apply the full elapsed time. Returns human-readable adjustment lines."""
        today = today or date.today()
        adjustments = []
        with Session(engine) as session:
            for resource in session.exec(select(Resource)).all():
                if resource.last_regen_at is None:
                    # First sighting starts the clock — no retroactive regen.
                    resource.last_regen_at = today
                    session.add(resource)
                    continue
                days = (today - resource.last_regen_at).days
                if days <= 0:
                    continue
                # Stamp even for mode "none" so enabling regen later doesn't
                # back-apply the inactive period.
                resource.last_regen_at = today
                new = regen_amount(
                    resource.regen_mode,
                    resource.amount,
                    resource.regen_rate,
                    resource.default_amount,
                    days,
                    resource.maximum,
                )
                if new != resource.amount:
                    adjustments.append(
                        f"{resource.title}: {resource.amount:g} → {new:g}"
                    )
                    resource.amount = new
                    resource.updated_at = datetime.now()
                session.add(resource)
            session.commit()
        return adjustments


class RewardAccess(ItemAccess[Reward, RewardFields]):
    db_model = Reward
    fields_model = RewardFields

    @classmethod
    def create(cls, item_fields: RewardFields) -> Reward:
        cls._validate(item_fields)
        return super().create(item_fields)

    @staticmethod
    def _validate(fields: RewardFields) -> None:
        # Table models skip pydantic validation, so enforce invariants here.
        if (fields.skill_id is None) == (fields.resource_id is None):
            raise ValueError("A reward needs exactly one of skill_id or resource_id")
        if fields.skill_id is not None and fields.amount <= 0:
            raise ValueError("Skill XP rewards must be positive — XP never decreases")
        if fields.resource_id is not None and fields.amount == 0:
            raise ValueError("Resource reward amount must be non-zero")
        if not fields.target_id:
            raise ValueError("A reward needs a target_id (task or quest)")

    @classmethod
    def list_for_target(cls, target_id: str) -> list[Reward]:
        return cls.list(col(Reward.target_id) == target_id)

    @classmethod
    def list_for_targets(cls, target_ids: list[str]) -> list[Reward]:
        if not target_ids:
            return []
        return cls.list(col(Reward.target_id).in_(target_ids))

    @classmethod
    def set_for_target(cls, target_id: str, rewards: list[RewardFields]) -> list[Reward]:
        """Replace the (ungranted) rewards on a task or quest. Granted rewards
        are immutable history and stay untouched. If the target is already
        done, the new rewards are granted immediately."""
        target = cls._get_target(target_id)
        if target is None:
            raise ValueError(f"No task or quest with id {target_id}")
        for fields in rewards:
            fields.target_id = target_id
            cls._validate(fields)
        with Session(engine) as session:
            existing = session.exec(
                select(Reward)
                .where(col(Reward.target_id) == target_id)
                .where(col(Reward.granted_at).is_(None))
            ).all()
            for reward in existing:
                session.delete(reward)
            session.commit()
        for fields in rewards:
            cls.create(fields)
        if target.status in ("done", "evaluated"):
            cls.grant_for_target(target_id)
        return cls.list_for_target(target_id)

    @classmethod
    def grant_for_target(cls, target_id: str) -> list[Reward]:
        """Grant all ungranted rewards of a target. Idempotent: granted rewards
        carry a granted_at stamp and are never applied again."""
        granted = []
        with Session(engine) as session:
            pending = session.exec(
                select(Reward)
                .where(col(Reward.target_id) == target_id)
                .where(col(Reward.granted_at).is_(None))
            ).all()
            for reward in pending:
                if reward.skill_id:
                    skill = session.get(Skill, reward.skill_id)
                    if not skill:
                        continue
                    skill.xp += round(reward.amount)
                    skill.updated_at = datetime.now()
                    session.add(skill)
                elif reward.resource_id:
                    resource = session.get(Resource, reward.resource_id)
                    if not resource:
                        continue
                    # Negative amounts are costs; balances clamp to [0, maximum]
                    # (grants are unconditional — affordability is the GM's call).
                    resource.amount = min(max(resource.amount + reward.amount, 0.0), resource.maximum)
                    resource.updated_at = datetime.now()
                    session.add(resource)
                reward.granted_at = datetime.now()
                session.add(reward)
                granted.append(reward)
            session.commit()
            for reward in granted:
                session.refresh(reward)
        return granted

    @staticmethod
    def _get_target(target_id: str):
        # Function-level imports: task/quest access participate in import
        # cycles with the package init.
        from dataaccess.quest_access import QuestAccess
        from dataaccess.task_access import TaskAccess

        return TaskAccess.get(target_id) or QuestAccess.get(target_id)
