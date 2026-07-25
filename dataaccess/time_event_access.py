from __future__ import annotations

from datetime import date, datetime

from sqlmodel import Session, col, select

from database import engine
from dataaccess.base_access import ItemAccess
from models import TimeEvent, TimeEventFields


class TimeEventAccess(ItemAccess[TimeEvent, TimeEventFields]):
    db_model = TimeEvent
    fields_model = TimeEventFields

    @classmethod
    def list(cls, *filters, include_archived: bool = False) -> list[TimeEvent]:
        if not include_archived:
            filters = (*filters, col(cls.db_model.archived).is_(False))
        return super().list(*filters)

    @classmethod
    def list_due_for_auto_archive(cls, today: date | None = None) -> list[TimeEvent]:
        """auto_archive=True events (archived ones already excluded by the
        default list() filter) whose end_time falls on a previous day."""
        today = today or date.today()
        return [
            event
            for event in cls.list(col(cls.db_model.auto_archive).is_(True))
            if event.end_time is not None and event.end_time.date() < today
        ]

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
                .where(col(TimeEvent.archived).is_(False))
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
