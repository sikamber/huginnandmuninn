from __future__ import annotations

from sqlmodel import Session, col, select

from database import engine
from dataaccess.base_access import ItemAccess
from models import TriggerEvent, TriggerEventFields, TriggerReward, TriggerRewardFields


class TriggerEventAccess(ItemAccess[TriggerEvent, TriggerEventFields]):
    db_model = TriggerEvent
    fields_model = TriggerEventFields

    @classmethod
    def list(
        cls, *filters, active: bool | None = None, include_archived: bool = False
    ) -> list[TriggerEvent]:
        if not include_archived:
            filters = (*filters, col(cls.db_model.archived).is_(False))
        if active is not None:
            filters = (*filters, col(cls.db_model.active) == active)
        return super().list(*filters)

    @classmethod
    def list_rewards(cls, trigger_event_id: str) -> list[TriggerReward]:
        with Session(engine) as session:
            return list(
                session.exec(
                    select(TriggerReward).where(
                        col(TriggerReward.trigger_event_id) == trigger_event_id
                    )
                ).all()
            )

    @staticmethod
    def _validate(fields: TriggerRewardFields) -> None:
        # Same invariants as RewardAccess._validate (Table models skip pydantic
        # validation, so enforce here).
        if (fields.skill_id is None) == (fields.resource_id is None):
            raise ValueError("A reward needs exactly one of skill_id or resource_id")
        if fields.skill_id is not None and fields.amount <= 0:
            raise ValueError("Skill XP rewards must be positive — XP never decreases")
        if fields.resource_id is not None and fields.amount == 0:
            raise ValueError("Resource reward amount must be non-zero")

    @classmethod
    def set_rewards(
        cls, trigger_event_id: str, rewards: list[TriggerRewardFields]
    ) -> list[TriggerReward]:
        """Replace this trigger event's reward definitions wholesale."""
        for fields in rewards:
            cls._validate(fields)
        with Session(engine) as session:
            existing = session.exec(
                select(TriggerReward).where(
                    col(TriggerReward.trigger_event_id) == trigger_event_id
                )
            ).all()
            for reward in existing:
                session.delete(reward)
            session.commit()
            created = []
            for fields in rewards:
                reward = TriggerReward(
                    **fields.model_dump(exclude={"trigger_event_id"}),
                    trigger_event_id=trigger_event_id,
                )
                session.add(reward)
                created.append(reward)
            session.commit()
            for reward in created:
                session.refresh(reward)
            return created

    @classmethod
    def fire(cls, trigger_event_id: str) -> list[dict]:
        """Apply every reward definition attached to this trigger event.
        Safe to call repeatedly — unlike Reward, these are reusable
        definitions, not once-only pending grants."""
        from dataaccess.gamification_access import RewardAccess

        with Session(engine) as session:
            rewards = session.exec(
                select(TriggerReward).where(
                    col(TriggerReward.trigger_event_id) == trigger_event_id
                )
            ).all()
            applied = []
            for reward in rewards:
                result = RewardAccess.apply_delta(
                    session, reward.skill_id, reward.resource_id, reward.amount
                )
                if result is not None:
                    applied.append(result)
            session.commit()
        return applied
