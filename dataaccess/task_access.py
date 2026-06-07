from __future__ import annotations
from typing import Any
from datetime import date, datetime
from sqlmodel import Session, col, select

from models import Task, TaskFields
from dataaccess import ActionableAccess
from database import engine


class TaskAccess(ActionableAccess[Task, TaskFields]):
    def _process_update_fields(self, fields: dict[str, Any], db_item: Task) -> None:
        """
        Add to (inherited) update flow:
        If task is marked completed, set 'completed_at'
        """
        if (
            fields.get("status") in ("done", "evaluated")
            and "completed_at" not in fields
            and db_item.completed_at is None
        ):
            fields["completed_at"] = datetime.now()

    def list(self, include_completed_since: date | None = None) -> list[Task]:
        with Session(engine) as session:
            if include_completed_since is None:
                statement = select(Task).where(col(Task.completed_at).is_not(None))
            else:
                statement = select(Task).where(
                    (col(Task.completed_at).is_not(None))
                    | (col(Task.completed_at) >= include_completed_since)
                )
            return list(session.exec(statement).all())
