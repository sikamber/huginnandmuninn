from __future__ import annotations
import logging
from datetime import date, datetime, time, timedelta

from sqlmodel import col

from cache import response_cache
from chat_deps import ChatDeps
from models import GMNote, GMNoteFields, InboxItemFields, Task, Quest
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


def _classify_container(children: list) -> str | None:
    """Radar check: is a live (active/tracked) quest/quest-line empty, or full of
    already-finished children (stalled — the parent itself was never updated)?"""
    if not children:
        return "empty"
    if all(c.status in ("done", "evaluated") for c in children):
        return "stalled"
    return None


def _missing_data(item, label: str) -> bool:
    """Radar check: is this live item missing data that would help decide when/how
    to engage with it? energy is task-only and threat_level is quest-only now —
    quest lines have neither and are never flagged for missing data here. Deadline
    never counts — plenty of items legitimately have none. Text isn't checked
    either — most actionables are self-explanatory from the title alone, so an
    empty body is normal rather than a gap."""
    if label == "task":
        return item.energy is None
    if label == "quest":
        return item.threat_level is None
    return False


def _format_missing_data_item(item, label: str) -> str:
    lines = [f"- [{item.id}] ({label}) {item.title}"]
    if label == "task":
        lines.append(f"  energy: {item.energy!r}")
    elif label == "quest":
        lines.append(f"  threat_level: {item.threat_level!r}")
    return "\n".join(lines)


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

    # Items marked done while still carrying an active user-review flag — the user
    # likely completed them without going through the review queue, so the flag
    # never got resolved. Handled independently of mark_done notes below.
    done_but_flagged = [(item, label) for item, label in unevaluated if item.user_review_flag]

    # Items already flagged for user review are excluded from every check below that
    # risks looping (due notes, radar). Once something is flagged, the nightly job
    # leaves it alone until the user clears the flag via the review queue — otherwise
    # an AI response that can only flag (not fix) would re-trigger the same finding
    # every night forever.
    flagged_ids: set[str] = {
        item.id
        for access, _ in ACTIONABLE_ACCESSORS
        for item in access.list(col(access.db_model.user_review_flag).is_(True))
    }

    # 2) Radar: empty/stalled containers and missing data among live (active/tracked)
    # quests, quest lines, and tasks.
    live_quests = [q for q in QuestAccess.list(status="active") if q.id not in flagged_ids]
    live_quest_lines = [ql for ql in QuestLineAccess.list(status="active") if ql.id not in flagged_ids]
    live_tasks = [t for t in TaskAccess.list(status=["active", "tracked"]) if t.id not in flagged_ids]

    tasks_by_quest_id: dict[str, list[Task]] = {}
    if live_quests:
        for t in TaskAccess.list(col(Task.quest_id).in_([q.id for q in live_quests])):
            tasks_by_quest_id.setdefault(t.quest_id, []).append(t)

    quests_by_quest_line_id: dict[str, list[Quest]] = {}
    if live_quest_lines:
        for q in QuestAccess.list(col(Quest.quest_line_id).in_([ql.id for ql in live_quest_lines])):
            quests_by_quest_line_id.setdefault(q.quest_line_id, []).append(q)

    empty_containers: list[tuple[object, str]] = []
    stalled_containers: list[tuple[object, str]] = []
    for quest in live_quests:
        classification = _classify_container(tasks_by_quest_id.get(quest.id, []))
        if classification == "empty":
            empty_containers.append((quest, "quest"))
        elif classification == "stalled":
            stalled_containers.append((quest, "quest"))
    for quest_line in live_quest_lines:
        classification = _classify_container(quests_by_quest_line_id.get(quest_line.id, []))
        if classification == "empty":
            empty_containers.append((quest_line, "quest_line"))
        elif classification == "stalled":
            stalled_containers.append((quest_line, "quest_line"))

    items_missing_data: list[tuple[object, str]] = [
        (item, label)
        for items, label in ((live_tasks, "task"), (live_quests, "quest"), (live_quest_lines, "quest_line"))
        for item in items
        if _missing_data(item, label)
    ]

    now = datetime.now()
    tracked_not_started: list[tuple[object, str]] = [
        (item, label)
        for items, label in ((live_tasks, "task"), (live_quests, "quest"), (live_quest_lines, "quest_line"))
        for item in items
        if item.status == "tracked" and item.start_time is not None and item.start_time > now
    ]

    # Radar: tasks whose scheduled end_time closed 2+ days ago (a full grace day past
    # "ended yesterday") without being marked done — likely a timed task/event that ran over.
    yesterday_start = datetime.combine(today - timedelta(days=1), time.min)
    overdue_unfinished: list[tuple[object, str]] = [
        (task, "task")
        for task in live_tasks
        if task.end_time is not None and task.end_time < yesterday_start
    ]

    # 2b) Radar: live children left behind under an archived quest/quest line — archiving
    # doesn't cascade, so these are likely orphaned by mistake.
    archived_quests = [q for q in QuestAccess.list(include_archived=True) if q.archived]
    archived_quest_lines = [
        ql for ql in QuestLineAccess.list(include_archived=True) if ql.archived
    ]
    orphaned_children: list[tuple[object, str]] = [
        (task, "task")
        for quest in archived_quests
        for task in TaskAccess.list_by_quest(quest.id)
        if task.status not in ("done", "evaluated") and task.id not in flagged_ids
    ] + [
        (quest, "quest")
        for quest_line in archived_quest_lines
        for quest in QuestAccess.list(quest_line_id=quest_line.id)
        if quest.status not in ("done", "evaluated") and quest.id not in flagged_ids
    ]

    # 3) Unfinished tasks/quests/quest lines with a time-triggered GM note that is due
    unfinished_targets: dict[str, tuple[object, str]] = {
        **{t.id: (t, "task") for t in TaskAccess.list(status="unfinished")},
        **{q.id: (q, "quest") for q in QuestAccess.list(status="unfinished")},
        **{ql.id: (ql, "quest_line") for ql in QuestLineAccess.list(status="unfinished")},
    }
    due_notes = [
        n for n in GMNoteAccess.list_time_triggered()
        if n.target_id in unfinished_targets and n.target_id not in flagged_ids
    ]

    # 4) AI step — only if there's anything to act on
    if (
        items_with_notes or done_but_flagged or due_notes
        or empty_containers or stalled_containers or items_missing_data or tracked_not_started
        or orphaned_children or overdue_unfinished
    ):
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

        if done_but_flagged:
            lines = []
            for item, label in done_but_flagged:
                lines.append(_format_item(item, label))
                lines.append(f"  user_review_text: {item.user_review_text!r}")
            parts.append(
                "## Done items still flagged for review\n"
                "These items are done but still carry an active user review flag — the user "
                "likely marked them done directly, without going through the review queue, so "
                "the flag was never resolved. For each, judge whether the reason it was flagged "
                "(user_review_text) is still relevant now that it's finished:\n"
                "- Still relevant (an unrelated concern or follow-up) — keep it flagged; update "
                "user_review_text with flag_for_review if the reason has changed now it's done.\n"
                "- No longer relevant (e.g. it was flagged for something completion makes moot, "
                "like a missing energy level) — clear the flag with mark_reviewed.\n\n"
                + "\n".join(lines)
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
                "— try to resolve it directly (update the item, move the note's trigger_date "
                "forward with update_gm_note, deactivate the note with "
                "update_gm_note(is_active=False) if it's no longer needed). If you can't "
                "resolve it yourself, flag the item for user review with flag_for_review "
                "(passing the matching item_type) — once flagged, this radar check leaves it "
                "alone until the user reviews it, so don't flag unless you're actually stuck."
                "\n\n" + "\n".join(lines)
            )

        if empty_containers:
            lines = [_format_item(item, label) for item, label in empty_containers]
            parts.append(
                "## Empty containers\n"
                "These quests/quest lines are active or tracked but have zero tasks/quests "
                "under them. Try to resolve it directly — create or find something for it. If "
                "you can't (e.g. it looks abandoned and you're unsure what to do), flag it for "
                "user review with flag_for_review explaining why — once flagged, this check "
                "leaves it alone until the user reviews it.\n\n" + "\n".join(lines)
            )

        if stalled_containers:
            lines = [_format_item(item, label) for item, label in stalled_containers]
            parts.append(
                "## Stalled containers (children finished, parent not updated)\n"
                "These quests/quest lines are active or tracked, but every task/quest under "
                "them is already done or evaluated — the work looks finished but nobody "
                "updated the parent. Try to resolve it directly — mark it done with "
                "update_quest/update_quest_line. If you're not sure it's actually complete, "
                "flag it for user review with flag_for_review instead — once flagged, this "
                "check leaves it alone until the user reviews it.\n\n" + "\n".join(lines)
            )

        if items_missing_data:
            lines = [_format_missing_data_item(item, label) for item, label in items_missing_data]
            parts.append(
                "## Possible missing data\n"
                "These active/tracked tasks are missing energy, or active quests are missing "
                "threat_level — either would help decide when and how to engage with them "
                "(a missing deadline does NOT count — "
                "plenty of items legitimately have none, and empty text isn't checked either — "
                "most actionables are self-explanatory from the title alone). Where you're "
                "confident about a reasonable value, set it directly with "
                "update_task/update_quest/update_quest_line, and list every change you make "
                "in your report (field, old -> new value) so the user can review and correct "
                "anything. If you're not confident enough to set a value yourself, flag it for "
                "user review with flag_for_review instead of leaving it — once flagged, this "
                "check leaves it alone until the user reviews it.\n\n" + "\n".join(lines)
            )

        if tracked_not_started:
            lines = [_format_item(item, label) for item, label in tracked_not_started]
            parts.append(
                "## Tracked but not started\n"
                "These items are tracked (top priority) but have a start_time still in the "
                "future — they can't actually be worked on yet, so they're likely tracked by "
                "mistake. Try to resolve it directly — untrack it (set status back to active) "
                "with the matching update_task/update_quest/update_quest_line tool. If that's "
                "wrong for some reason, flag it for user review with flag_for_review instead — "
                "once flagged, this check leaves it alone until the user reviews it.\n\n"
                + "\n".join(lines)
            )

        if orphaned_children:
            lines = [_format_item(item, label) for item, label in orphaned_children]
            parts.append(
                "## Live children of an archived parent\n"
                "These tasks/quests still have an open status, but their parent quest/quest "
                "line has been archived (archiving doesn't cascade to children). Decide what "
                "to do with each — archive it too if it's no longer relevant (matching its "
                "parent), reassign it elsewhere (clear its quest_id/quest_line_id), or flag "
                "it for user review with flag_for_review if you're unsure. Flag the child "
                "itself, not the archived parent — an archived item is excluded from the "
                "review queue, so flagging it wouldn't surface anything.\n\n" + "\n".join(lines)
            )

        if overdue_unfinished:
            lines = [_format_item(item, label) for item, label in overdue_unfinished]
            parts.append(
                "## Scheduled tasks overdue\n"
                "These tasks have an end_time that passed before yesterday (2+ days ago) and are "
                "still active/tracked — the scheduled window closed without the task being marked "
                "done. Try to resolve it directly first — if it was actually completed, mark it "
                "done; if it's still relevant, reschedule it with a new start_time/end_time. If "
                "neither fits, flag it for user review with flag_for_review instead — once "
                "flagged, this check leaves it alone until the user reviews it.\n\n" + "\n".join(lines)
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

    # 5) Mark all originally-done items as evaluated (direct, regardless of AI)
    for item, label in unevaluated:
        access = ACCESS_BY_LABEL[label]
        access.update(item.id, access.fields_model(status="evaluated"))

    # 6) Ensure every unfinished item has an active "regularcheckin" GM note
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

    # 7) Post report to inbox
    if resource_adjustments:
        report += "\n\n## Resource adjustments\n" + "\n".join(
            f"- {line}" for line in resource_adjustments
        )
    InboxAccess.create(InboxItemFields(text=f"# AI Review — {today}\n\n{report}"))
    response_cache.invalidate()

    return report
