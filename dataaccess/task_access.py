from __future__ import annotations

## from os import times_result
from datetime import date
from typing import Literal
from sqlalchemy import SQLColumnExpression
from sqlmodel import col

from models import Task, TaskFields, Quest, GMNote
from dataaccess.base_access import ActionableAccess, StatusFilterType
from models.base_models import StatusType


class TaskAccess(ActionableAccess[Task, TaskFields]):
    db_model = Task
    fields_model = TaskFields

    @classmethod
    def list(
        cls,
        *filters: SQLColumnExpression[bool],
        quest_id: str | None = None,
        status: StatusFilterType = None,
        notstatus: StatusType | None = None,
        **kwargs,
    ) -> list[Task]:
        if quest_id is not None:
            filters = (*filters, (col(cls.db_model.quest_id) == quest_id))
        return super().list(*filters, status=status, notstatus=notstatus, **kwargs)

    @classmethod
    def list_by_quest(cls, quest_id: str) -> list[Task]:
        return TaskAccess.list(col(Task.quest_id) == quest_id)

    @classmethod
    def list_due_for_auto_archive(cls, today: date | None = None) -> list[Task]:
        """auto_archive=True tasks (archived ones already excluded by the
        default list() filter) whose relevant time — end_time, or start_time
        if no end_time — falls on a previous day."""
        today = today or date.today()
        due = []
        for task in cls.list(col(cls.db_model.auto_archive).is_(True)):
            relevant = task.end_time or task.start_time
            if relevant is not None and relevant.date() < today:
                due.append(task)
        return due

    @classmethod
    def description(
        cls,
        task: Task,
        scope: Literal["minimal", "standard", "verbose"] = "standard",
        prefetched_quests_by_id: dict[str, Quest] | None = None,
        prefetched_gm_notes_by_item_id: dict[str, list[GMNote]] | None = None,
    ) -> str:
        # Function-level imports: QuestAccess/GMNoteAccess import TaskAccess back,
        # so module-level imports would create a cycle during package init.
        from dataaccess.gm_note_access import GMNoteAccess
        from dataaccess.quest_access import QuestAccess

        if task.quest_id is None:
            quest = None
        elif prefetched_quests_by_id is not None:
            quest = prefetched_quests_by_id.get(task.quest_id)
        else:
            quest = QuestAccess.get(task.quest_id)

        lines = [
            f"{task.id} - {task.title}",
            f"text: {task.text or 'none'}",
            f"status: {task.status}",
            f"energy: {task.energy}",
            f"quest_id/title: {f'{quest.id} - {quest.title}' if quest else 'no quest'}",
        ]
        if scope == "minimal":
            return "\n".join(lines)

        lines.extend(
            [
                f"deadline: {task.deadline}",
                f"size: {task.size}",
                f"prerequisite_id: {task.prerequisite_id}",
                f"last user review: {task.last_user_review}",
                f"context_tags: {task.context_tags}",
            ]
        )
        if scope == "standard":
            return "\n".join(lines)

        if prefetched_gm_notes_by_item_id is not None:
            notes = prefetched_gm_notes_by_item_id.get(task.id, [])
        else:
            notes = GMNoteAccess.list_notes_for_item(task.id)
        if notes:
            lines.append("gm_notes:")
            for note in notes:
                for line in GMNoteAccess.description(note).split("\n"):
                    lines.append(f"  {line}")

        return "\n".join(lines)
