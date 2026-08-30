from __future__ import annotations
from datetime import datetime

from sqlmodel import Session, col, select

from database import engine
from gamification import regen_amount
from models import (
    CharacterClass,
    CharacterClassFields,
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


class CharacterClassAccess(ItemAccess[CharacterClass, CharacterClassFields]):
    db_model = CharacterClass
    fields_model = CharacterClassFields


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
    def regen_due(cls, now: datetime | None = None) -> bool:
        """Cheap, no-side-effect mirror of apply_regen's elapsed-time
        condition — is there anything for it to actually do right now? With
        continuous elapsed time this is true almost any time it's checked
        (some time has always passed), which is intentional — apply_regen's
        per-call adjustment is proportional to however much that is, so
        checking it often just means smaller, more frequent updates instead
        of one lump once a day."""
        now = now or datetime.now()
        return any(
            resource.last_regen_at is None or now > resource.last_regen_at
            for resource in cls.list()
        )

    @classmethod
    def apply_regen(cls, now: datetime | None = None) -> list[str]:
        """Apply automatic decay/replenishment for the elapsed wall-clock time
        since each resource's last adjustment (fractional days, not whole
        ones) — safe to call at any frequency; a five-minute gap applies a
        five-minute-sized adjustment instead of waiting for a full day to
        elapse. Returns human-readable adjustment lines."""
        now = now or datetime.now()
        adjustments = []
        with Session(engine) as session:
            for resource in session.exec(select(Resource)).all():
                if resource.last_regen_at is None:
                    # First sighting starts the clock — no retroactive regen.
                    resource.last_regen_at = now
                    session.add(resource)
                    continue
                elapsed_days = (now - resource.last_regen_at).total_seconds() / 86400
                if elapsed_days <= 0:
                    continue
                # Stamp even for mode "none" so enabling regen later doesn't
                # back-apply the inactive period.
                resource.last_regen_at = now
                new = regen_amount(
                    resource.regen_mode,
                    resource.amount,
                    resource.regen_rate,
                    resource.default_amount,
                    elapsed_days,
                    resource.maximum,
                )
                if new != resource.amount:
                    # Always store the precise value — even a sub-visible
                    # sliver — so frequent checks accumulate correctly instead
                    # of losing tiny amounts between calls. Only report it
                    # when the rounded display value actually moved, so
                    # checking every few minutes doesn't spam the log with
                    # "7 → 7"-looking no-op lines.
                    if f"{new:g}" != f"{resource.amount:g}":
                        adjustments.append(
                            f"{resource.title}: {resource.amount:g} → {new:g}"
                        )
                    resource.amount = new
                    resource.updated_at = now
                session.add(resource)
            session.commit()
        return adjustments


class LevelUpAccess:
    """Acknowledgement side of the level-up watermark. Pending level-ups are
    derived in main.build_gamification_data (level > acknowledged_level); this
    is the only thing that moves the watermark."""

    KINDS = {"skill": Skill, "skill_tree": SkillTree, "class": CharacterClass}

    @classmethod
    def acknowledge(cls, kind: str, item_id: str, level: int) -> str | None:
        """Raise the watermark to `level`. Monotonic — an ack that arrives out
        of order (or twice) can never lower it and re-open a celebration that
        has already been shown. Returns the item's title if the watermark
        actually moved, None if it was already at or above `level`."""
        db_model = cls.KINDS.get(kind)
        if db_model is None:
            raise ValueError(f"Unknown level-up kind {kind!r}")
        with Session(engine) as session:
            item = session.get(db_model, item_id)
            if item is None:
                raise ValueError(f"No {kind} with id {item_id}")
            if level <= item.acknowledged_level:
                return None
            item.acknowledged_level = level
            item.updated_at = datetime.now()
            session.add(item)
            session.commit()
            return item.title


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
    def apply_delta(
        cls,
        session: Session,
        skill_id: str | None,
        resource_id: str | None,
        amount: float,
    ) -> dict | None:
        """Apply a single skill-XP or resource-amount delta within an existing
        session (no commit — caller owns the transaction). Returns a summary
        dict, or None if the target skill/resource no longer exists. Shared
        by the once-only grant path below and by repeatable-fire mechanisms
        (e.g. TriggerEvent) that apply the same kind of delta on demand."""
        if skill_id:
            skill = session.get(Skill, skill_id)
            if not skill:
                return None
            skill.xp += round(amount)
            skill.updated_at = datetime.now()
            session.add(skill)
            return {"skill_id": skill_id, "amount": amount}
        if resource_id:
            resource = session.get(Resource, resource_id)
            if not resource:
                return None
            # Negative amounts are costs; balances clamp to [0, maximum]
            # (grants are unconditional — affordability is the GM's call).
            resource.amount = min(max(resource.amount + amount, 0.0), resource.maximum)
            resource.updated_at = datetime.now()
            session.add(resource)
            return {"resource_id": resource_id, "amount": amount}
        return None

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
                applied = cls.apply_delta(session, reward.skill_id, reward.resource_id, reward.amount)
                if applied is None:
                    continue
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
