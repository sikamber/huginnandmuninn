from __future__ import annotations
import logging
from datetime import date, timedelta

from sqlmodel import col

from cache import response_cache
from chat_deps import ChatDeps
from models import GMNote, GMNoteFields, InboxItemFields
from dataaccess import (
    TaskAccess,
    QuestAccess,
    QuestLineAccess,
    GMNoteAccess,
    InboxAccess,
    AICallAccess,
    ResourceAccess,
)

REGULAR_CHECKIN_DAYS = 14

ACTIONABLE_ACCESSORS = (
    (TaskAccess, "task"),
    (QuestAccess, "quest"),
    (QuestLineAccess, "quest_line"),
)
ACCESS_BY_LABEL = {label: access for access, label in ACTIONABLE_ACCESSORS}

logger = logging.getLogger("huginn")


def _format_item(item, type_label: str) -> str:
    line = f"- [{item.id}] ({type_label}) {item.title}"
    if item.text:
        line += f"\n  {item.text}"
    return line


def _format_note(note: GMNote) -> str:
    line = f"  - GM note [{note.id}] (note_type={note.note_type}, trigger_type={note.trigger_type})"
    if note.text:
        line += f"\n    {note.text}"
    if note.trigger_date:
        line += f"\n    trigger_date: {note.trigger_date}"
    return line


async def run_nightly_review(agent) -> str:
    """Run the nightly GM-note-driven review job. Returns a summary written to the inbox."""
    today = date.today()

    # 0) Resource decay/replenishment — before the AI step so an AI failure
    # never skips it, and isolated so a regen failure never kills the review.
    resource_adjustments: list[str] = []
    try:
        resource_adjustments = ResourceAccess.apply_daily_regen(today)
    except Exception:
        logger.exception("Resource regen failed during nightly review")

    # 1) Done-but-unevaluated tasks/quests/quest lines: find ones with a "mark_done" GM note
    unevaluated: list[tuple[object, str]] = [
        (item, label)
        for access, label in ACTIONABLE_ACCESSORS
        for item in access.list_unevaluated()
    ]
    notes_by_target: dict[str, list[GMNote]] = {}
    if unevaluated:
        for note in GMNoteAccess.list(
            col(GMNote.target_id).in_([item.id for item, _ in unevaluated]),
            col(GMNote.trigger_type) == "mark_done",
        ):
            notes_by_target.setdefault(note.target_id, []).append(note)
    items_with_notes = [
        (item, label) for item, label in unevaluated if item.id in notes_by_target
    ]

    # 2) Unfinished tasks/quests/quest lines with a time-triggered GM note that is due
    unfinished_targets: dict[str, tuple[object, str]] = {
        **{t.id: (t, "task") for t in TaskAccess.list(status="unfinished")},
        **{q.id: (q, "quest") for q in QuestAccess.list(status="unfinished")},
        **{ql.id: (ql, "quest_line") for ql in QuestLineAccess.list(status="unfinished")},
    }
    due_notes = [
        n for n in GMNoteAccess.list_time_triggered() if n.target_id in unfinished_targets
    ]

    # 3) AI step — only if there's anything to act on
    if items_with_notes or due_notes:
        parts = []

        if items_with_notes:
            lines = []
            for item, label in items_with_notes:
                lines.append(_format_item(item, label))
                for note in notes_by_target[item.id]:
                    lines.append(_format_note(note))
            parts.append(
                "## Completed items with follow-up notes\n"
                "These tasks/quests/quest lines were marked done and have a GM note "
                "(trigger_type=mark_done) describing what should happen next (e.g. create a "
                "recurring follow-up task, or some other follow-up). Act on each note using "
                "create_task/create_gm_note as appropriate, then deactivate the note with "
                "update_gm_note(is_active=False) once handled.\n\n" + "\n".join(lines)
            )

        if due_notes:
            lines = []
            for note in due_notes:
                item, type_label = unfinished_targets[note.target_id]
                lines.append(_format_item(item, type_label))
                lines.append(_format_note(note))
            parts.append(
                "## Unfinished items with a due check-in note\n"
                "These tasks/quests/quest lines have a GM note (trigger_type=time) whose "
                "trigger_date has been reached. Read each note and follow up as it describes "
                "— this may mean flagging the item for user review with flag_for_review "
                "(passing the matching item_type), updating it with the matching "
                "update_task/update_quest/update_quest_line tool, and/or moving the note's "
                "trigger_date forward with update_gm_note. If the note is no longer needed, "
                "deactivate it with update_gm_note(is_active=False).\n\n" + "\n".join(lines)
            )

        prompt = (
            f"You are running the scheduled nightly review for {today}.\n\n"
            + "\n\n".join(parts)
            + "\n\nAfter acting on the items above, write a short markdown report summarising "
            "what you did and any follow-up the user should be aware of. Do not include a "
            "preamble — your text output will be saved to the inbox as the report."
        )

        result = await agent.run(prompt, deps=ChatDeps(mode="nightly_review"))
        report = result.output
        AICallAccess.log("nightly_review", result)
    else:
        report = "Nothing required AI follow-up tonight."

    # 4) Mark all originally-done items as evaluated (direct, regardless of AI)
    for item, label in unevaluated:
        access = ACCESS_BY_LABEL[label]
        access.update(item.id, access.fields_model(status="evaluated"))

    # 5) Ensure every unfinished item has an active "regularcheckin" GM note
    have_checkin = {
        n.target_id
        for n in GMNoteAccess.list(col(GMNote.note_type) == "regularcheckin")
    }
    for item, _ in unfinished_targets.values():
        if item.id not in have_checkin:
            GMNoteAccess.create(
                GMNoteFields(
                    target_id=item.id,
                    title="Regular check-in",
                    text=(
                        "If it's been a while since the user last reviewed this item "
                        "(see last_user_review), flag it for user review with a short "
                        "user_review_text, then move this note's trigger_date forward by "
                        "~2 weeks using update_gm_note. Otherwise just push trigger_date "
                        "forward without flagging."
                    ),
                    trigger_type="time",
                    note_type="regularcheckin",
                    trigger_date=today + timedelta(days=REGULAR_CHECKIN_DAYS),
                )
            )

    # 6) Post report to inbox
    if resource_adjustments:
        report += "\n\n## Resource adjustments\n" + "\n".join(
            f"- {line}" for line in resource_adjustments
        )
    InboxAccess.create(InboxItemFields(text=f"# AI Review — {today}\n\n{report}"))
    response_cache.invalidate()

    return report
