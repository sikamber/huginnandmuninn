from contextlib import asynccontextmanager
from datetime import date, datetime, timedelta
import json
import logging
import os
from zoneinfo import ZoneInfo
from typing import Literal, Any

from models.base_models import LevelType, StatusType
from models.gm_note import GMNoteTrigger, GMNoteType
from models.inbox import InboxStatusType

logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s: %(message)s")
logger = logging.getLogger("huginn")

# from apscheduler.schedulers.asyncio import AsyncIOScheduler
from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.responses import FileResponse, Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, ValidationError
from pydantic_ai import Agent
from pydantic_ai.messages import (
    ModelRequest,
    ModelResponse,
    TextPart,
    ToolCallPart,
    ToolReturnPart,
    UserPromptPart,
)
from pydantic_ai.models.anthropic import AnthropicModelSettings
from sqlmodel import col

CACHE_SETTINGS = AnthropicModelSettings(
    anthropic_cache_tool_definitions="1h",
    anthropic_cache_instructions="1h",
)

from backup import (
    SchemaVersionError,
    export_data as build_export_data,
    import_data as apply_import_data,
)
from cache import response_cache
from database import create_tables
from models import (
    Quest,
    QuestFields,
    QuestLine,
    QuestLineFields,
    Task,
    TaskFields,
    InboxItemFields,
    GMNote,
    GMNoteFields,
    SubjectFields,
    LogEntryFields,
)
from dataaccess import (
    TaskAccess,
    QuestAccess,
    QuestLineAccess,
    InboxAccess,
    GMNoteAccess,
    SubjectAccess,
    AICallAccess,
    LogEntryAccess,
)
from jobs import run_nightly_review
from review import get_all_review_items, get_next_review_item_formatted

# scheduler = AsyncIOScheduler(timezone="Europe/Copenhagen")


# async def _ai_review_job():
#     await run_nightly_review(agent)


@asynccontextmanager
async def lifespan(app: FastAPI):
    create_tables()
    # scheduler.add_job(_ai_review_job, "cron", hour=2, minute=0)
    # scheduler.start()
    yield
    # scheduler.shutdown()


app = FastAPI(lifespan=lifespan)
agent = Agent("anthropic:claude-sonnet-4-6")


ENERGY_ORDER = {"low": 0, "medium": 1, "high": 2}


def _within_energy(item_energy: str | None, max_energy: str | None) -> bool:
    if max_energy is None or item_energy is None:
        return True
    return ENERGY_ORDER.get(item_energy, 0) <= ENERGY_ORDER.get(max_energy, 2)


def build_quest_data(
    energy_level: str | None = None, status_filter: str = "tracked"
) -> dict:
    today = date.today()
    now = datetime.now()
    all_qls = QuestLineAccess.list()
    all_quests = QuestAccess.list()
    all_tasks = TaskAccess.list()

    filtered_qls = [
        ql
        for ql in all_qls
        if ql.status == status_filter and _within_energy(ql.energy, energy_level)
    ]
    filtered_quests = [
        q
        for q in all_quests
        if q.status == status_filter and _within_energy(q.energy, energy_level)
    ]
    filtered_ql_ids = {ql.id for ql in filtered_qls}

    hidden = sum(
        1 for i in all_qls + all_quests if not _within_energy(i.energy, energy_level)
    )
    deferred = sum(
        1 for i in all_qls + all_quests if i.defer_until and i.defer_until > now
    )

    tasks_by_quest: dict[str, list] = {}
    questless_tasks = []
    for t in all_tasks:
        if (
            t.status not in ("done", "evaluated")
            and _within_energy(t.energy, energy_level)
            and not (t.defer_until and t.defer_until > now)
        ):
            if t.quest_id:
                tasks_by_quest.setdefault(t.quest_id, []).append(t)
            else:
                questless_tasks.append(t)

    def _task_dict(t) -> dict:
        d: dict = {"id": t.id, "title": t.title, "threat_level": t.threat_level}
        if t.energy:
            d["energy"] = t.energy
        if t.deadline:
            d["due_days"] = (t.deadline.date() - today).days
        return d

    def _quest_dict(q) -> dict:
        return {
            "id": q.id,
            "title": q.title,
            "status": q.status,
            "tasks": [_task_dict(t) for t in tasks_by_quest.get(q.id, [])],
        }

    quest_lines_data = []
    for ql in filtered_qls:
        ql_quests = [
            q
            for q in all_quests
            if q.quest_line_id == ql.id
            and q.status != "done"
            and _within_energy(q.energy, energy_level)
        ]
        quest_lines_data.append(
            {
                "id": ql.id,
                "title": ql.title,
                "quests": [_quest_dict(q) for q in ql_quests],
            }
        )

    standalone = [
        _quest_dict(q)
        for q in filtered_quests
        if q.quest_line_id not in filtered_ql_ids
    ]

    return {
        "quest_lines": quest_lines_data,
        "standalone_quests": standalone,
        "questless_tasks": [_task_dict(t) for t in questless_tasks],
        "hidden": hidden,
        "deferred": deferred,
    }


@agent.system_prompt
def static_prompt() -> str:
    return """You are a personal assistant that helps the user manage their work.

## Structure
- **Task**: a single action. Can stand alone or belong to a Quest. Tasks never belong directly to a Quest Line.
- **Quest**: a multi-step outcome. Can stand alone or belong to a Quest Line.
- **Quest Line**: a long-running project spanning more than a few days. Contains Quests, not Tasks directly.

## Status vocabulary (Task, Quest, and Quest Line)
- **available**: exists but not currently being pursued
- **active**: actively being worked on
- **tracked**: top priority — surface proactively in every conversation
- **done**: completed by the user, pending nightly evaluation
- **evaluated**: confirmed complete by the nightly review job

## Fields
These fields apply to tasks, quests, AND quest lines unless noted:
- `text`: description / static notes about the item
- `deadline`: userfacing deadline (date and time)
- `deadline_type` (quests and quest lines only): hard (must happen by deadline) or soft (would like to by deadline). Tasks have no deadline_type — any task deadline is treated as significant.
- `defer_until`: hide from radar/quest overview until this date
- `energy`: low / medium / high — context needed to engage with this item
- `threat_level` (tasks and inbox items): high / medium (default) / low — urgency/importance. Inbox items starting with "!" are automatically high priority, "!!" critical.
- `size`: Fibonacci size (1, 2, 3, 5, 8, 13, 21)
- `user_review_flag` / `user_review_text`: when flagged, the item surfaces in the user review queue with this note
- `last_user_review`: timestamp of last time the user reviewed this item
- `context_tags` (tasks only): list of context strings for the dashboard (e.g. ["Needs to happen today", "Self-care options"]). Keep names consistent so tasks group into the same card. Pass [] to clear.

## GM notes — working memory and follow-ups
GM notes are your working memory: observations, hunches, and follow-up instructions attached to a
task, quest, or quest line (`target_id`). Use create_gm_note / update_gm_note / list_gm_notes.
- `trigger_type`:
  - `time`: act on this note once `trigger_date` is reached (checked nightly for tasks)
  - `mark_done`: act on this note once the target task is marked done (checked nightly)
  - `review`: surfaced as context during interactive user review, no automatic trigger
- `note_type`:
  - `regularcheckin`: the nightly job ensures every unfinished task has one of these — don't create your own
  - `recurring`: instructions for recreating a recurring task
  - `other`: anything else
- Deactivate a note (`update_gm_note(is_active=False)`) once you've acted on it.

## General behaviour
- Summarise meaningfully — don't just read lists back.
- Do not use emojis or emoticons.
- For initial overviews, use data already in context — do not call list_tasks unless the user explicitly asks.
- When creating a quest or quest line, `status` is required — choose available/active/tracked/done based on what the user said and confirm before creating.
- When the user says goodbye, create or update subjects to capture anything worth remembering. Ask if unsure.
- When helping with a specific review item, the user controls advancing to the next item via the interface — do not call mark_reviewed yourself. Just help with what was asked and stop.
- After calling tools, do not describe what the tools did in your response — the interface shows tool events separately. Focus your response on analysis, next steps, or answering the user's question.

## Radar rules
- Flag any quest line with no quests at status 'active' or 'tracked' — it may be stalled.
- Flag any tracked quest with no tasks.
- Suggest archiving quests or quest lines with no activity and no upcoming deadlines."""


@agent.system_prompt
def dynamic_prompt() -> str:
    now = datetime.now(ZoneInfo("Europe/Copenhagen"))
    parts = [
        f"The current date and time is {now.strftime('%A, %-d %B %Y %H:%M')} (Copenhagen time)."
    ]

    tracked_qls = QuestLineAccess.list(col(QuestLine.status) == "tracked")
    if tracked_qls:
        parts.append("\n## Tracked Quest Lines")
        for ql in tracked_qls:
            line = f"\n### {ql.title}"
            if ql.text:
                line += f"\n{ql.text}"
            parts.append(line)

    tracked_quests = QuestAccess.list(col(Quest.status) == "tracked")
    if tracked_quests:
        parts.append("\n## Tracked Quests")
        for q in tracked_quests:
            line = f"\n### {q.title}"
            if q.text:
                line += f"\n{q.text}"
            parts.append(line)

    return "\n".join(parts)


# --- Helpers ---


def _patch(fields_model, **kwargs):
    return fields_model(**{k: v for k, v in kwargs.items() if v is not None})


_ACCESS_BY_TYPE = {
    "task": TaskAccess,
    "quest": QuestAccess,
    "quest_line": QuestLineAccess,
}


def _access_for(item_type: str):
    return _ACCESS_BY_TYPE.get(item_type)


# --- Task tools ---


@agent.tool_plain
async def create_task(
    title: str,
    text: str | None = None,
    quest_id: str | None = None,
    status: StatusType = "active",
    deadline: datetime | None = None,
    defer_until: datetime | None = None,
    energy: LevelType | None = None,
    threat_level: LevelType = "medium",
    size: int | None = None,
) -> dict:
    """Create a single action. Tasks belong to quests (quest_id), never directly to quest lines.
    status: available / active / tracked / done / evaluated (default active).
    Size uses Fibonacci scale: 1, 2, 3, 5, 8, 13, 21. threat_level: high / medium (default) / low."""
    response_cache.invalidate()
    return compact(
        TaskAccess.create(
            TaskFields(
                title=title,
                text=text or "",
                quest_id=quest_id,
                status=status,
                deadline=deadline,
                defer_until=defer_until,
                energy=energy,
                threat_level=threat_level,
                size=size,
            )
        )
    )


# TODO: Make task list (and this tool) support finding tasks that were done earlier
@agent.tool_plain
async def list_tasks() -> list[str]:
    """List tasks as a compact summary. By default only active tasks (not done/evaluated)."""
    tasks = TaskAccess.list(notstatus="evaluated")
    result = [TaskAccess.description(task) for task in tasks]
    return result


# TODO: Continue fixing from here
@agent.tool_plain
async def update_task(
    task_id: str,
    title: str | None = None,
    status: str | None = None,
    text: str | None = None,
    deadline: datetime | None = None,
    defer_until: datetime | None = None,
    energy: str | None = None,
    size: int | None = None,
    quest_id: str | None = None,
    threat_level: str | None = None,
    context_tags: list[str] | None = None,
) -> dict | None:
    """Update any fields on a task. Valid statuses: available, active, tracked, done, evaluated.
    threat_level: high / medium / low. context_tags: list of context strings for the dashboard (pass [] to clear)."""
    response_cache.invalidate()
    result = TaskAccess.update(
        task_id,
        _patch(
            TaskFields,
            title=title,
            status=status,
            text=text,
            deadline=deadline,
            defer_until=defer_until,
            energy=energy,
            size=size,
            quest_id=quest_id,
            threat_level=threat_level,
            context_tags=context_tags,
        ),
    )
    return compact(result) if result else None


# --- Quest tools ---


@agent.tool_plain
async def create_quest(
    title: str,
    status: StatusType,
    text: str | None = None,
    quest_line_id: str | None = None,
    size: int | None = None,
    deadline: datetime | None = None,
    deadline_type: str | None = None,
) -> dict:
    """Create a multi-step outcome. status is required — choose: available, active, tracked, or done.
    Size uses Fibonacci scale: 1, 2, 3, 5, 8, 13, 21. deadline_type: hard or soft."""
    response_cache.invalidate()
    return compact(
        QuestAccess.create(
            QuestFields(
                title=title,
                text=text or "",
                status=status,
                quest_line_id=quest_line_id,
                size=size,
                deadline=deadline,
                deadline_type=deadline_type,
            )
        )
    )


@agent.tool_plain
async def list_quests(
    status: StatusType | Literal["finished", "unfinished"] | None = "unfinished",
    quest_line_id: str | None = None,
) -> list[dict]:
    """List quests. By default excludes completed ones."""
    return compact_list(QuestAccess.list(status=status, quest_line_id=quest_line_id))


@agent.tool_plain
async def update_quest(
    quest_id: str,
    title: str | None = None,
    status: str | None = None,
    text: str | None = None,
    deadline: datetime | None = None,
    deadline_type: str | None = None,
    defer_until: datetime | None = None,
    energy: str | None = None,
    size: int | None = None,
    quest_line_id: str | None = None,
) -> dict | None:
    """Update any fields on a quest. Valid statuses: available, active, tracked, done, evaluated."""
    response_cache.invalidate()
    result = QuestAccess.update(
        quest_id,
        _patch(
            QuestFields,
            title=title,
            status=status,
            text=text,
            deadline=deadline,
            deadline_type=deadline_type,
            defer_until=defer_until,
            energy=energy,
            size=size,
            quest_line_id=quest_line_id,
        ),
    )
    return compact(result) if result else None


# --- Quest Line tools ---


@agent.tool_plain
async def create_quest_line(
    title: str,
    status: StatusType,
    text: str | None = None,
    deadline: datetime | None = None,
    deadline_type: str | None = None,
) -> dict:
    """Create a long-running project. status is required — choose: available, active, tracked, or done."""
    response_cache.invalidate()
    return compact(
        QuestLineAccess.create(
            QuestLineFields(
                title=title,
                text=text or "",
                status=status,
                deadline=deadline,
                deadline_type=deadline_type,
            )
        )
    )


@agent.tool_plain
async def list_quest_lines(include_done: bool = False) -> list[dict]:
    """List quest lines. By default excludes completed ones."""
    if include_done:
        status = None
    else:
        status = "unfinished"
    return compact_list(QuestLineAccess.list(status=status))


@agent.tool_plain
async def update_quest_line(
    quest_line_id: str,
    title: str | None = None,
    status: str | None = None,
    text: str | None = None,
    deadline: datetime | None = None,
    deadline_type: str | None = None,
    defer_until: datetime | None = None,
    energy: str | None = None,
    size: int | None = None,
) -> dict | None:
    """Update any fields on a quest line. Valid statuses: available, active, tracked, done, evaluated."""
    response_cache.invalidate()
    result = QuestLineAccess.update(
        quest_line_id,
        _patch(
            QuestLineFields,
            title=title,
            status=status,
            text=text,
            deadline=deadline,
            deadline_type=deadline_type,
            defer_until=defer_until,
            energy=energy,
            size=size,
        ),
    )
    return compact(result) if result else None


# --- Review tools ---


@agent.tool_plain
async def mark_reviewed(item_type: str, item_id: str) -> bool:
    """Mark an item as reviewed — clears its review flag and updates last_user_review.
    item_type must be 'task', 'quest', or 'quest_line'."""
    response_cache.invalidate()
    access = _access_for(item_type)
    return access.mark_reviewed(item_id) is not None if access else False


@agent.tool_plain
async def flag_for_review(item_type: str, item_id: str, user_review_text: str) -> bool:
    """Flag an item to appear in the user review queue with a note explaining why.
    item_type must be 'task', 'quest', or 'quest_line'."""
    response_cache.invalidate()
    access = _access_for(item_type)
    return (
        access.flag_for_review(item_id, user_review_text) is not None
        if access
        else False
    )


@agent.tool_plain
async def next_review_item() -> dict | None:
    """Get the single item most overdue for user review. Returns None if nothing needs reviewing."""
    return get_next_review_item_formatted()


# --- GM note tools ---


@agent.tool_plain
async def create_gm_note(
    target_id: str,
    title: str,
    text: str,
    trigger_type: GMNoteTrigger | None = None,
    note_type: GMNoteType | None = None,
    trigger_date: date | None = None,
) -> dict:
    """Create a GM note — your working memory attached to a task, quest, or quest line (target_id).
    trigger_type: 'time' (act when trigger_date is reached), 'mark_done' (act when the target task
    is marked done), or 'review' (context for interactive user review, no automatic trigger).
    note_type: 'regularcheckin', 'recurring', or 'other'."""
    response_cache.invalidate()
    return compact(
        GMNoteAccess.create(
            GMNoteFields(
                target_id=target_id,
                title=title,
                text=text,
                trigger_type=trigger_type,
                note_type=note_type,
                trigger_date=trigger_date,
            )
        )
    )


@agent.tool_plain
async def update_gm_note(
    note_id: str,
    text: str | None = None,
    trigger_date: date | None = None,
    is_active: bool | None = None,
) -> dict | None:
    """Update a GM note. Set is_active=False once a note has been acted on and is no longer needed."""
    response_cache.invalidate()
    result = GMNoteAccess.update(
        note_id,
        _patch(
            GMNoteFields,
            text=text,
            trigger_date=trigger_date,
            is_active=is_active,
        ),
    )
    return compact(result) if result else None


@agent.tool_plain
async def list_gm_notes(target_id: str) -> list[dict]:
    """List active GM notes attached to a task, quest, or quest line."""
    return compact_list(GMNoteAccess.list(col(GMNote.target_id) == target_id))


# --- Inbox tools ---


@agent.tool_plain
async def create_inbox_item(text: str) -> dict:
    """Capture something into the inbox without processing it yet. Prefix with "!" for high
    priority or "!!" for critical — these sort first and surface as critical items."""
    response_cache.invalidate()
    return compact(InboxAccess.create(InboxItemFields(text=text)))


@agent.tool_plain
async def get_next_inbox_item() -> dict | None:
    """Get the next unprocessed inbox item."""
    item = InboxAccess.get_next()
    return compact(item) if item else None


@agent.tool_plain
async def get_next_item() -> dict | None:
    """Get the next item that needs attention: inbox items first, then the most overdue review
    item. Returns the item with a 'kind' field ('inbox' or 'review'), or None if nothing needs attention."""
    return _next_item()


@agent.tool_plain
async def list_inbox_items() -> list[dict]:
    """List all unprocessed inbox items. Use when the user wants an overview; use
    get_next_inbox_item to process them one at a time."""
    return compact_list(InboxAccess.list_unprocessed())


@agent.tool_plain
async def update_inbox_item(item_id: str, status: InboxStatusType) -> dict | None:
    """Update an inbox item's status. Valid values: 'unprocessed', 'processed', 'deferred'
    (deferred items stay in the queue but sort last)."""
    response_cache.invalidate()
    result = InboxAccess.update(item_id, InboxItemFields(status=status))
    return compact(result) if result else None


# --- Subject tools ---


@agent.tool_plain
async def create_subject(
    title: str,
    text: str,
    summary: str,
    state: str = "open",
) -> dict:
    """Create a new subject. summary is a single sentence used in the system prompt — keep it
    concise. text is the full memory contents."""
    response_cache.invalidate()
    return compact(
        SubjectAccess.create(
            SubjectFields(title=title, text=text, summary=summary, state=state)
        )
    )


@agent.tool_plain
async def update_subject(
    subject_id: str,
    title: str | None = None,
    text: str | None = None,
    summary: str | None = None,
    state: str | None = None,
) -> dict | None:
    """Update a subject. Always update summary when updating text — it is what gets shown in context."""
    response_cache.invalidate()
    result = SubjectAccess.update(
        subject_id,
        _patch(
            SubjectFields,
            title=title,
            text=text,
            summary=summary,
            state=state,
        ),
    )
    return compact(result) if result else None


@agent.tool_plain
async def list_subjects() -> list[dict]:
    """List all subjects (open and closed) with id, title, and state. Use get_subject to retrieve full contents."""
    return compact_list(SubjectAccess.list())


@agent.tool_plain
async def get_subject(subject_id: str) -> dict | None:
    """Retrieve the full contents of a subject."""
    s = SubjectAccess.get(subject_id)
    return compact(s) if s else None


@agent.tool_plain
async def write_log(title: str, text: str = "") -> dict:
    """Write a log entry visible in the activity log. Use for summaries, observations,
    or notes you want the user to be able to review later."""
    return compact(LogEntryAccess.write(title, text))


# --- Helpers ---


def compact(item) -> dict:
    return item.model_dump(mode="json", exclude_none=True)


def compact_list(items) -> list[dict]:
    return [compact(i) for i in items]


_TOOL_LABELS = {
    "create_task": "Task created",
    "update_task": "Task updated",
    "create_quest": "Quest created",
    "update_quest": "Quest updated",
    "create_quest_line": "Quest line created",
    "update_quest_line": "Quest line updated",
    "create_subject": "Subject created",
    "update_subject": "Subject updated",
    "create_inbox_item": "Inbox item added",
    "update_inbox_item": "Inbox item updated",
    "create_gm_note": "GM note created",
    "update_gm_note": "GM note updated",
    "mark_reviewed": "Marked reviewed",
    "flag_for_review": "Flagged for review",
}

_ID_ARGS = {
    "task_id",
    "quest_id",
    "quest_line_id",
    "subject_id",
    "item_id",
    "item_type",
    "note_id",
    "target_id",
}
_SKIP_FIELDS = {
    "id",
    "created_at",
    "updated_at",
    "completed_at",
    "last_user_review",
    "title",
    "text",
    "quest_line_id",
    "quest_id",
    "target_id",
}
_CREATE_TOOLS = {
    "create_task",
    "create_quest",
    "create_quest_line",
    "create_subject",
    "create_inbox_item",
    "create_gm_note",
}


def extract_tool_events(result) -> list[str]:
    returns: dict[str, Any] = {}
    for msg in result.all_messages():
        for part in getattr(msg, "parts", []):
            if not isinstance(part, ToolReturnPart):
                continue
            tid = getattr(part, "tool_call_id", None)
            if tid is None:
                continue
            try:
                content = part.content
                if isinstance(content, str):
                    returns[tid] = json.loads(content)
                elif isinstance(content, dict):
                    returns[tid] = content
                else:
                    returns[tid] = None
            except Exception:
                returns[tid] = None

    events = []
    for msg in result.all_messages():
        for part in getattr(msg, "parts", []):
            if not isinstance(part, ToolCallPart):
                continue
            name = getattr(part, "tool_name", None)
            if name not in _TOOL_LABELS:
                continue
            label = _TOOL_LABELS[name]
            try:
                if hasattr(part, "args_as_dict"):
                    args = part.args_as_dict()
                else:
                    raw = getattr(part, "args", {})
                    if isinstance(raw, str):
                        args = json.loads(raw) if raw else {}
                    elif isinstance(raw, dict):
                        args = raw
                    else:
                        args = {}
            except Exception:
                args = {}

            tid = getattr(part, "tool_call_id", None)
            ret = returns.get(tid) if tid is not None else None

            item_name = None
            if isinstance(ret, dict):
                item_name = ret.get("title") or ret.get("text")
            if not item_name:
                item_name = args.get("title") or args.get("text")

            if name in _CREATE_TOOLS:
                if isinstance(ret, dict):
                    changes = {
                        k: v
                        for k, v in ret.items()
                        if k not in _SKIP_FIELDS and v is not None
                    }
                else:
                    changes = {
                        k: v
                        for k, v in args.items()
                        if k not in _ID_ARGS
                        and v is not None
                        and k not in ("title", "text")
                    }
            else:
                changes = {
                    k: v
                    for k, v in args.items()
                    if k not in _ID_ARGS
                    and v is not None
                    and k not in ("title", "text")
                }

            parts_str = label
            if item_name:
                parts_str += f": {item_name}"
            if changes:
                parts_str += (
                    " (" + ", ".join(f"{k}: {v}" for k, v in changes.items()) + ")"
                )
            events.append(parts_str)
    return events


# --- Logging ---


def log_run(label: str, result) -> None:
    usage = result.usage()
    logger.info(
        "[%s] tokens — input: %s, output: %s, total: %s",
        label,
        usage.request_tokens,
        usage.response_tokens,
        usage.total_tokens,
    )


# --- API ---


class HistoryMessage(BaseModel):
    role: str
    content: str


class ChatRequest(BaseModel):
    message: str
    history: list[HistoryMessage] = []
    energy_level: str | None = None
    mode: str | None = None


class ChatResponse(BaseModel):
    response: str
    tool_events: list[str] = []
    quest_data: dict | None = None


class InboxRequest(BaseModel):
    text: str


def build_history(history: list[HistoryMessage]):
    result = []
    for msg in history:
        if msg.role == "user":
            result.append(ModelRequest(parts=[UserPromptPart(content=msg.content)]))
        else:
            result.append(ModelResponse(parts=[TextPart(content=msg.content)]))
    return result


@app.get("/inbox/next")
async def inbox_next() -> dict:
    item = InboxAccess.get_next()
    return {
        "item": compact(item) if item else None,
        "count": len(InboxAccess.list_unprocessed()),
    }


class InboxAdvanceRequest(BaseModel):
    item_id: str
    action: Literal["processed", "deferred"]


@app.post("/inbox/advance")
async def inbox_advance(request: InboxAdvanceRequest) -> dict:
    response_cache.invalidate()
    InboxAccess.update(request.item_id, InboxItemFields(status=request.action))  # type: ignore[arg-type]
    item = InboxAccess.get_next()
    return {
        "item": compact(item) if item else None,
        "count": len(InboxAccess.list_unprocessed()),
    }


@app.get("/review/next")
async def review_next() -> dict:
    return {
        "item": get_next_review_item_formatted(),
        "count": len(get_all_review_items()),
    }


class ReviewAdvanceRequest(BaseModel):
    item_id: str
    item_type: Literal["task", "quest", "quest_line"]
    action: Literal["mark", "defer", "done"]


@app.post("/review/advance")
async def review_advance(request: ReviewAdvanceRequest) -> dict:
    response_cache.invalidate()
    defer_to = datetime.now() + timedelta(days=7)
    access = _access_for(request.item_type)  # type: ignore[arg-type]
    if access:
        if request.action == "done" and request.item_type == "task":
            TaskAccess.update(request.item_id, TaskFields(status="done"))
            access.mark_reviewed(request.item_id)
        elif request.action == "defer":
            access.update(  # type: ignore[arg-type]
                request.item_id, _patch(access.fields_model, defer_until=defer_to)
            )
            access.mark_reviewed(request.item_id)
        else:
            access.mark_reviewed(request.item_id)
    return {
        "item": get_next_review_item_formatted(),
        "count": len(get_all_review_items()),
    }


@app.post("/inbox")
async def add_to_inbox(request: InboxRequest) -> dict:
    response_cache.invalidate()
    item = InboxAccess.create(InboxItemFields(text=request.text))
    return {"id": item.id}


class InitialRequest(BaseModel):
    mode: str
    force: bool = False
    energy_level: str | None = None


@app.get("/quests")
async def quests_data(energy: str | None = None, status: str = "tracked") -> dict:
    return build_quest_data(energy, status)


@app.post("/chat")
async def chat(request: ChatRequest) -> ChatResponse:
    history = build_history(request.history)
    message = request.message
    if request.energy_level:
        message = f"[My current energy level: {request.energy_level}]\n{message}"
    result = await agent.run(
        message,
        message_history=history,
        model_settings=CACHE_SETTINGS,
    )
    log_run("chat", result)
    AICallAccess.log("chat", result)
    return ChatResponse(response=result.output, tool_events=extract_tool_events(result))


@app.get("/dashboard")
async def dashboard() -> dict:
    today = date.today()
    now = datetime.now()
    all_tasks = TaskAccess.list()
    active = [
        t
        for t in all_tasks
        if t.status not in ("done", "evaluated")
        and t.context_tags
        and not (t.defer_until and t.defer_until > now)
    ]

    groups: dict[str, list] = {}
    for task in active:
        td = {
            "id": task.id,
            "title": task.title,
            "threat_level": task.threat_level,
            "energy": task.energy,
            "due_days": (task.deadline.date() - today).days if task.deadline else None,
        }
        for tag in task.context_tags:
            groups.setdefault(tag, []).append(td)

    return {"groups": [{"tag": tag, "tasks": tasks} for tag, tasks in groups.items()]}


@app.post("/tasks/{task_id}/complete")
async def complete_task(task_id: str) -> dict:
    result = TaskAccess.update(task_id, TaskFields(status="done"))
    response_cache.invalidate()
    return {"ok": True} if result else {"ok": False}


@app.post("/jobs/ai-review")
async def trigger_ai_review() -> dict:
    """Manually trigger the nightly review job."""
    summary = await run_nightly_review(agent)
    return {"summary": summary}


@app.get("/ai-calls")
async def list_ai_calls(limit: int = 50) -> list[dict]:
    calls = sorted(AICallAccess.list(), key=lambda c: c.created_at, reverse=True)
    return [c.model_dump(mode="json") for c in calls[:limit]]


@app.get("/log-entries")
async def list_log_entries(limit: int = 50) -> list[dict]:
    entries = sorted(LogEntryAccess.list(), key=lambda e: e.created_at, reverse=True)
    return [e.model_dump(mode="json") for e in entries[:limit]]


# --- Import / export ---


@app.get("/export")
async def export_data() -> Response:
    filename = f"muninn-export-{datetime.now().strftime('%Y%m%d-%H%M%S')}.json"
    return Response(
        content=json.dumps(build_export_data(), indent=2),
        media_type="application/json",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@app.post("/import")
async def import_data(file: UploadFile = File(...)) -> dict:
    try:
        data = json.loads(await file.read())
    except json.JSONDecodeError:
        raise HTTPException(status_code=400, detail="Invalid JSON file")
    if not isinstance(data, dict):
        raise HTTPException(status_code=400, detail="Invalid export file format")
    try:
        counts = apply_import_data(data)
    except SchemaVersionError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except ValidationError as e:
        raise HTTPException(status_code=400, detail=f"Invalid export data: {e}")
    response_cache.invalidate()
    return {"ok": True, "counts": counts}


@app.get("/import")
async def import_page() -> FileResponse:
    for path in ("frontend/dist/import.html", "frontend/public/import.html"):
        if os.path.exists(path):
            return FileResponse(path)
    raise HTTPException(status_code=404)


# Serve frontend static files — must be mounted last, after all API routes.
if os.path.isdir("frontend/dist"):
    app.mount("/", StaticFiles(directory="frontend/dist", html=True), name="static")
