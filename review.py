from __future__ import annotations

from sqlmodel import col

from models import Task, Quest, QuestLine, GMNote, ActionableFields
from models.base_models import LEVEL_ORDER
from dataaccess import (
    TaskAccess,
    QuestAccess,
    QuestLineAccess,
    GMNoteAccess,
)


def _gm_notes_for(item_id: str) -> list[dict]:
    notes = GMNoteAccess.list(col(GMNote.target_id) == item_id)
    return [
        {
            "id": n.id,
            "title": n.title,
            "text": n.text,
            "trigger_type": n.trigger_type,
            "note_type": n.note_type,
            "trigger_date": str(n.trigger_date) if n.trigger_date else None,
        }
        for n in notes
    ]


def get_all_review_items() -> list[Task | Quest | QuestLine]:
    def _sort_key(item: ActionableFields):
        # threat_level is quest-only now — Task/QuestLine fall back to the neutral
        # "medium" weight and effectively sort by last_user_review among themselves.
        threat = getattr(item, "threat_level", None)
        return (-LEVEL_ORDER.get(threat, LEVEL_ORDER[None]), item.last_user_review)

    items = (
        TaskAccess.list_for_user_review()
        + QuestAccess.list_for_user_review()
        + QuestLineAccess.list_for_user_review()
    )
    items.sort(key=_sort_key)
    return items


def get_next_review_item() -> Task | Quest | QuestLine | None:
    items = get_all_review_items()
    if not items:
        return None

    return items[0]


_TYPE_NAME: dict[type, str] = {Task: "task", Quest: "quest", QuestLine: "quest_line"}


def get_next_review_item_formatted() -> dict | None:
    item = get_next_review_item()
    if item is None:
        return None

    item_type = _TYPE_NAME[type(item)]
    result: dict = {
        "type": item_type,
        "id": item.id,
        "title": item.title,
        "text": item.text,
        "user_review_text": item.user_review_text,
        "status": item.status,
        "last_user_review": str(item.last_user_review),
        "gm_notes": _gm_notes_for(item.id),
    }

    if item_type == "quest":
        result["tasks"] = [
            {"id": t.id, "title": t.title, "status": t.status, "text": t.text}
            for t in TaskAccess.list_by_quest(item.id)
        ]
    elif item_type == "quest_line":
        result["quests"] = [
            {"id": q.id, "title": q.title, "status": q.status, "text": q.text}
            for q in QuestAccess.list_by_questline(item.id)
        ]

    return result
