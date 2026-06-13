from __future__ import annotations
from typing import Any
from datetime import date, datetime
from sqlmodel import col

from models import Task, TaskFields
from dataaccess import ActionableAccess


class TaskAccess(ActionableAccess[Task, TaskFields]):
    store_model = Task
    fields_model = TaskFields

    @classmethod
    def create(cls, item_fields: TaskFields) -> Task:
        if item_fields.status in ("done", "evaluated") and item_fields.completed_at is None:
            item_fields = item_fields.model_copy(update={"completed_at": datetime.now()})
        return super().create(item_fields)

    @classmethod
    def _process_update_fields(cls, fields: dict[str, Any], db_item: Task) -> None:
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

    # TODO: Fix all these list methods (or remove them if they only need default filters)
    @classmethod
    def list_active(cls, include_completed_since: date | None = None) -> list[Task]:
        if include_completed_since is None:
            return cls.list(col(Task.completed_at).is_(None))
        else:
            return cls.list(
                (col(Task.completed_at).is_not(None))
                | (col(Task.completed_at) >= include_completed_since)
            )

    @classmethod
    def list_unevaluated(cls):
        return cls.list(col(Task.status) == "done")
