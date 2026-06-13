from __future__ import annotations
from datetime import datetime
from sqlmodel import Session, col, select
from models import Subject, SubjectFields
from dataaccess import ItemAccess
from database import engine


class SubjectAccess(ItemAccess[Subject, SubjectFields]):
    store_model = Subject
    fields_model = SubjectFields

    @classmethod
    def listactive(
        cls, include_inactive_since: datetime | None = None
    ) -> list[Subject]:
        with Session(engine) as session:
            statement = select(Subject)
            if include_inactive_since is None:
                statement = statement.where(col(Subject.state) == "open")
            else:
                statement = statement.where(
                    (col(Subject.state) == "open")
                    | (col(Subject.updated_at) > include_inactive_since)
                )
            return list(session.exec(statement).all())

    @classmethod
    def get(cls, subject_id: str) -> Subject | None:
        with Session(engine) as session:
            return session.get(Subject, subject_id)
