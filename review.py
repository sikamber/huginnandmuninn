from __future__ import annotations
from datetime import date, datetime, timedelta

from sqlmodel import col

from models import Quest, QuestLine, InboxItem, GMNote, ActionableFields
from dataaccess import (
    InboxAccess,
    TaskAccess,
    QuestAccess,
    QuestLineAccess,
    GMNoteAccess,
    SubjectAccess,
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


def get_critical_items(today: date | None = None) -> list[dict]:
    """Returns items needing immediate attention with a reason for each."""
    if today is None:
        today = date.today()
    now = datetime.now()

    tasks = TaskAccess.list_active()
    quests = QuestAccess.listactive()
    quest_lines = QuestLineAccess.listactive()
    done_quests = QuestAccess.list(col(Quest.status) == "done")
    done_quest_lines = QuestLineAccess.list(col(QuestLine.status) == "done")
    urgent_inbox = InboxAccess.list(col(InboxItem.status) == "unprocessed")

    done_quest_ids = {q.id for q in done_quests}
    done_ql_ids = {ql.id for ql in done_quest_lines}
    quest_by_id = {q.id: q for q in quests + done_quests}

    critical = []
    seen_ids = set()

    def _add(item_id, title, reason):
        if item_id not in seen_ids:
            seen_ids.add(item_id)
            critical.append({"id": item_id, "title": title, "reason": reason})

    # Task deadlines — tasks have no hard/soft distinction, any deadline is significant
    for task in tasks:
        if not task.deadline:
            continue
        if task.deadline <= now:
            _add(task.id, task.title, f"deadline missed ({task.deadline.date()})")
        elif task.deadline <= now + timedelta(days=7):
            _add(
                task.id,
                task.title,
                f"deadline in {(task.deadline - now).days}d ({task.deadline.date()})",
            )

    # Quest / quest line deadlines — keep the hard(7d)/soft(14d) distinction
    for item in quests + quest_lines:
        if not item.deadline:
            continue
        if item.deadline_type == "hard":
            if item.deadline <= now:
                _add(item.id, item.title, f"hard deadline missed ({item.deadline.date()})")
            elif item.deadline <= now + timedelta(days=7):
                _add(
                    item.id,
                    item.title,
                    f"hard deadline in {(item.deadline - now).days}d ({item.deadline.date()})",
                )
        elif item.deadline_type == "soft":
            if item.deadline <= now + timedelta(days=14):
                _add(
                    item.id,
                    item.title,
                    f"soft deadline in {(item.deadline - now).days}d ({item.deadline.date()})",
                )

    # Tasks belonging to done quests
    for task in tasks:
        if task.quest_id and task.quest_id in done_quest_ids:
            _add(task.id, task.title, "belongs to completed quest")

    # Quests belonging to done quest lines
    for quest in quests:
        if quest.quest_line_id and quest.quest_line_id in done_ql_ids:
            _add(quest.id, quest.title, "belongs to completed quest line")

    # Urgent inbox items
    for item in urgent_inbox:
        if item.text.startswith("!!"):
            _add(item.id, item.text[:60], "urgent inbox item")

    # High-threat tasks whose quest isn't tracked (or no quest)
    for task in tasks:
        if task.threat_level == "high":
            quest = quest_by_id.get(task.quest_id) if task.quest_id else None
            if quest is None or quest.status != "tracked":
                reason = (
                    "high-threat, quest not tracked"
                    if quest
                    else "high-threat, no parent quest"
                )
                _add(task.id, task.title, reason)

    return critical


def _is_review_due(item: ActionableFields, today: date) -> bool:
    if not item.user_review_flag:
        return False
    if item.defer_until and item.defer_until.date() > today:
        return False
    return True


def count_review_items(today: date | None = None) -> int:
    """Count items currently flagged and due for user review."""
    if today is None:
        today = date.today()

    items = TaskAccess.list_active() + QuestAccess.listactive() + QuestLineAccess.listactive()
    return sum(1 for item in items if _is_review_due(item, today))


def get_next_review_item(today: date | None = None) -> dict | None:
    if today is None:
        today = date.today()

    tasks = TaskAccess.list_active()
    quests = QuestAccess.listactive()
    quest_lines = QuestLineAccess.listactive()

    candidates = []
    for item_type, item in (
        [("task", t) for t in tasks]
        + [("quest", q) for q in quests]
        + [("quest_line", ql) for ql in quest_lines]
    ):
        if _is_review_due(item, today):
            candidates.append((item.last_user_review, item_type, item))

    if not candidates:
        return None

    candidates.sort(key=lambda x: x[0])
    _, item_type, item = candidates[0]

    result = {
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
            for t in tasks
            if t.quest_id == item.id
        ]
    elif item_type == "quest_line":
        result["quests"] = [
            {"id": q.id, "title": q.title, "status": q.status, "text": q.text}
            for q in quests
            if q.quest_line_id == item.id
        ]

    return result


def build_review_summary(today: date | None = None) -> str:
    if today is None:
        today = date.today()

    critical = get_critical_items(today)
    all_inbox = InboxAccess.list_unprocessed()
    noncritical_inbox = [i for i in all_inbox if not i.text.startswith("!!")]
    review_count = count_review_items(today)
    open_subjects = SubjectAccess.listactive()

    parts = []

    if critical:
        lines = "\n".join(f"- {item['title']} — {item['reason']}" for item in critical)
        parts.append(f"**{len(critical)} critical item(s):**\n{lines}")

    counts = []
    if noncritical_inbox:
        counts.append(f"**{len(noncritical_inbox)} inbox item(s)** to process")
    if review_count:
        counts.append(f"**{review_count} item(s)** due for review")
    if counts:
        parts.append("\n".join(counts))

    if open_subjects:
        subject_lines = "\n".join(
            f"- **{s.title}**" + (f" — {s.summary}" if s.summary else "")
            for s in open_subjects
        )
        parts.append(f"**Open subjects:**\n{subject_lines}")

    if not parts:
        return "Everything looks clear — no critical items, no inbox, nothing due for review."

    return "\n\n".join(parts)
