from __future__ import annotations

from datetime import datetime

from sqlmodel import Session, col, select

from database import engine
from dataaccess.base_access import ItemAccess
from models import TimeEvent, TimeEventFields


class TimeEventAccess(ItemAccess[TimeEvent, TimeEventFields]):
    db_model = TimeEvent
    fields_model = TimeEventFields

    @classmethod
    def list_due(cls) -> list[TimeEvent]:
        """TimeEvents whose start_time has passed but whose resource delta
        (if any) hasn't been applied yet."""
        return cls.list(
            col(TimeEvent.start_time) <= datetime.now(),
            col(TimeEvent.triggered_at).is_(None),
        )

    @classmethod
    def apply_due(cls) -> list[str]:
        """Apply the resource delta (if any) for every due TimeEvent and stamp
        triggered_at. Idempotent — a triggered event is never re-applied."""
        from dataaccess.gamification_access import RewardAccess

        lines = []
        with Session(engine) as session:
            due = session.exec(
                select(TimeEvent)
                .where(col(TimeEvent.start_time) <= datetime.now())
                .where(col(TimeEvent.triggered_at).is_(None))
            ).all()
            for event in due:
                if event.resource_id and event.resource_amount:
                    RewardAccess.apply_delta(
                        session, None, event.resource_id, event.resource_amount
                    )
                    lines.append(
                        f"{event.title}: applied {event.resource_amount:g} to resource {event.resource_id}"
                    )
                event.triggered_at = datetime.now()
                session.add(event)
            session.commit()
        return lines
