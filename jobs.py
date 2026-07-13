from __future__ import annotations
import logging
from datetime import date, timedelta

from sqlmodel import col

from cache import response_cache
from models import GMNote, GMNoteFields, TaskFields, InboxItemFields
from dataaccess import (
    TaskAccess,
    GMNoteAccess,
    InboxAccess,
    AICallAccess,
    ResourceAccess,
)

REGULAR_CHECKIN_DAYS = 14

logger = logging.getLogger("huginn")


def _format_task(task) -> str:
    line = f"- [{task.id}] {task.title}"
    if task.text:
        line += f"\n  {task.text}"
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

    # 1) Done-but-unevaluated tasks: find ones with a "mark_done" GM note
    unevaluated = TaskAccess.list_unevaluated()
    notes_by_task: dict[str, list[GMNote]] = {}
    if unevaluated:
        for note in GMNoteAccess.list(
            col(GMNote.target_id).in_([t.id for t in unevaluated]),
            col(GMNote.trigger_type) == "mark_done",
        ):
            notes_by_task.setdefault(note.target_id, []).append(note)
    tasks_with_notes = [t for t in unevaluated if t.id in notes_by_task]

    # 2) Unfinished tasks with a time-triggered GM note that is due
    unfinished = TaskAccess.list(status="unfinished")
    unfinished_by_id = {t.id: t for t in unfinished}
    due_notes = [
        n for n in GMNoteAccess.list_time_triggered() if n.target_id in unfinished_by_id
    ]

    # 3) AI step — only if there's anything to act on
    if tasks_with_notes or due_notes:
        parts = []

        if tasks_with_notes:
            lines = []
            for task in tasks_with_notes:
                lines.append(_format_task(task))
                for note in notes_by_task[task.id]:
                    lines.append(_format_note(note))
            parts.append(
                "## Completed tasks with follow-up notes\n"
                "These tasks were marked done and have a GM note (trigger_type=mark_done) "
                "describing what should happen next (e.g. create a recurring follow-up task, "
                "or some other follow-up). Act on each note using create_task/create_gm_note "
                "as appropriate, then deactivate the note with update_gm_note(is_active=False) "
                "once handled.\n\n" + "\n".join(lines)
            )

        if due_notes:
            lines = []
            for note in due_notes:
                task = unfinished_by_id[note.target_id]
                lines.append(_format_task(task))
                lines.append(_format_note(note))
            parts.append(
                "## Unfinished tasks with a due check-in note\n"
                "These tasks have a GM note (trigger_type=time) whose trigger_date has been "
                "reached. Read each note and follow up as it describes — this may mean "
                "flagging the task for user review with flag_for_review, updating the task, "
                "and/or moving the note's trigger_date forward with update_gm_note. If the "
                "note is no longer needed, deactivate it with update_gm_note(is_active=False).\n\n"
                + "\n".join(lines)
            )

        prompt = (
            f"You are running the scheduled nightly review for {today}.\n\n"
            + "\n\n".join(parts)
            + "\n\nAfter acting on the items above, write a short markdown report summarising "
            "what you did and any follow-up the user should be aware of. Do not include a "
            "preamble — your text output will be saved to the inbox as the report."
        )

        result = await agent.run(prompt)
        report = result.output
        AICallAccess.log("nightly_review", result)
    else:
        report = "Nothing required AI follow-up tonight."

    # 4) Mark all originally-done tasks as evaluated (direct, regardless of AI)
    for task in unevaluated:
        TaskAccess.update(task.id, TaskFields(status="evaluated"))

    # 5) Ensure every unfinished task has an active "regularcheckin" GM note
    have_checkin = {
        n.target_id
        for n in GMNoteAccess.list(col(GMNote.note_type) == "regularcheckin")
    }
    for task in unfinished:
        if task.id not in have_checkin:
            GMNoteAccess.create(
                GMNoteFields(
                    target_id=task.id,
                    title="Regular check-in",
                    text=(
                        "If it's been a while since the user last reviewed this task "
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
