from __future__ import annotations
from sqlmodel import col
from models import Quest, QuestFields, QuestLine, QuestLineFields
from dataaccess import ActionableAccess


class QuestLineAccess(ActionableAccess[QuestLine, QuestLineFields]):
    store_model = QuestLine
    fields_model = QuestLineFields

    @classmethod
    def listactive(cls, include_done: bool = False) -> list[QuestLine]:
        if include_done:
            return cls.list()
        return cls.list(col(QuestLine.status) != "done")


class QuestAccess(ActionableAccess[Quest, QuestFields]):
    store_model = Quest
    fields_model = QuestFields

    @classmethod
    def listactive(
        cls, include_done: bool = False, quest_line_id: str | None = None
    ) -> list[Quest]:
        filters = []
        if not include_done:
            filters.append(col(Quest.status) != "done")
        if quest_line_id:
            filters.append(col(Quest.quest_line_id) == quest_line_id)
        return cls.list(*filters)
