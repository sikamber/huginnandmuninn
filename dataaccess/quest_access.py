from __future__ import annotations
from typing import Literal
from sqlalchemy import SQLColumnExpression
from sqlmodel import col
from models import Task, Quest, QuestFields, QuestLine, QuestLineFields, GMNote
from dataaccess.base_access import ActionableAccess
from dataaccess.gm_note_access import GMNoteAccess


class QuestLineAccess(ActionableAccess[QuestLine, QuestLineFields]):
    db_model = QuestLine
    fields_model = QuestLineFields

    @classmethod
    def description(
        cls,
        quest_line: QuestLine,
        scope: Literal["minimal", "standard", "verbose"] = "standard",
        prefetched_quests_by_quest_line_id: dict[str, list[Quest]] | None = None,
        prefetched_gm_notes_by_item_id: dict[str, list[GMNote]] | None = None,
    ) -> str:
        lines = [
            f"{quest_line.id} - {quest_line.title}",
            f"text: {quest_line.text or 'none'}",
            f"status: {quest_line.status}",
        ]
        if scope == "minimal":
            return "\n".join(lines)

        lines.extend(
            [
                f"deadline: {quest_line.deadline}",
                f"deadline_type: {quest_line.deadline_type}",
                f"energy: {quest_line.energy}",
                f"last user review: {quest_line.last_user_review}",
            ]
        )
        if scope == "standard":
            return "\n".join(lines)

        if prefetched_quests_by_quest_line_id is not None:
            quests = prefetched_quests_by_quest_line_id.get(quest_line.id, [])
        else:
            quests = QuestAccess.list_by_questline(quest_line.id)
        if quests:
            lines.append("quests:")
            for quest in quests:
                for line in QuestAccess.description(quest, "minimal").split("\n"):
                    lines.append(f"  {line}")
        else:
            lines.append("quests: none")

        if prefetched_gm_notes_by_item_id is not None:
            notes = prefetched_gm_notes_by_item_id.get(quest_line.id, [])
        else:
            notes = GMNoteAccess.list_notes_for_item(quest_line.id)
        if notes:
            lines.append("gm_notes:")
            for note in notes:
                for line in GMNoteAccess.description(note).split("\n"):
                    lines.append(f"  {line}")

        return "\n".join(lines)


class QuestAccess(ActionableAccess[Quest, QuestFields]):
    db_model = Quest
    fields_model = QuestFields

    @classmethod
    def list_by_questline(cls, questline_id: str) -> list[Quest]:
        return cls.list(col(Quest.quest_line_id) == questline_id)

    @classmethod
    def list(
        cls,
        *filters: SQLColumnExpression[bool],
        quest_line_id: str | None = None,
        **kwargs,
    ) -> list[db_model]:
        if quest_line_id is not None:
            filters = (*filters, (col(cls.db_model.quest_line_id) == quest_line_id))
        return super().list(*filters, **kwargs)

    @classmethod
    def description(
        cls,
        quest: Quest,
        scope: Literal["minimal", "standard", "verbose"] = "standard",
        prefetched_quest_lines_by_id: dict[str, QuestLine] | None = None,
        prefetched_tasks_by_quest_id: dict[str, list[Task]] | None = None,
        prefetched_gm_notes_by_item_id: dict[str, list[GMNote]] | None = None,
    ) -> str:
        # Function-level import: TaskAccess imports QuestAccess back, so a
        # module-level import would create a cycle during package init.
        from dataaccess.task_access import TaskAccess

        if quest.quest_line_id is None:
            quest_line = None
        elif prefetched_quest_lines_by_id is not None:
            quest_line = prefetched_quest_lines_by_id.get(quest.quest_line_id)
        else:
            quest_line = QuestLineAccess.get(quest.quest_line_id)

        if prefetched_tasks_by_quest_id is not None:
            tasks = prefetched_tasks_by_quest_id.get(quest.id, [])
        else:
            tasks = TaskAccess.list_by_quest(quest.id)

        if prefetched_gm_notes_by_item_id is not None:
            notes = prefetched_gm_notes_by_item_id.get(quest.id, [])
        else:
            notes = GMNoteAccess.list_notes_for_item(quest.id)

        # Minimal scope
        lines = [
            f"{quest.id} - {quest.title}",
            f"text: {quest.text or 'none'}",
            f"status: {quest.status}",
            f"threat: {quest.threat_level}",
            f"quest_line: {f'{quest_line.id} - {quest_line.title}' if quest_line else 'none'}",
        ]
        if scope == "minimal":
            return "\n".join(lines)

        # Standard scope
        lines.extend(
            [
                f"deadline: {quest.deadline}",
                f"deadline_type: {quest.deadline_type}",
                f"energy: {quest.energy}",
                f"size: {quest.size}",
                f"last user review: {quest.last_user_review}",
            ]
        )
        task_description_scope = "standard" if scope == "verbose" else "minimal"

        if tasks:
            lines.append("tasks:")
            for task in tasks:
                for line in TaskAccess.description(task, task_description_scope).split(
                    "\n"
                ):
                    lines.append(f"  {line}")
        else:
            lines.append("tasks: none")

        if scope == "standard":
            return "\n".join(lines)

        # Verbose scope
        if notes:
            lines.append("gm_notes:")
            for note in notes:
                for line in GMNoteAccess.description(note).split("\n"):
                    lines.append(f"  {line}")

        return "\n".join(lines)
