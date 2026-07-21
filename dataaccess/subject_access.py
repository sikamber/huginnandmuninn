from __future__ import annotations
from sqlmodel import Session
from models import Subject, SubjectFields
from dataaccess import ItemAccess
from database import engine


class SubjectAccess(ItemAccess[Subject, SubjectFields]):
    db_model = Subject
    fields_model = SubjectFields

    @classmethod
    def get(cls, subject_id: str) -> Subject | None:
        with Session(engine) as session:
            return session.get(Subject, subject_id)
