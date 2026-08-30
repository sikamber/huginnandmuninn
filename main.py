from contextlib import asynccontextmanager
from datetime import date, datetime, time, timedelta
import json
import logging
import os
from zoneinfo import ZoneInfo
from typing import Literal

from models.base_models import LevelType, StatusType, ContainerStatusType
from models.gm_note import GMNoteTrigger, GMNoteType
from models.inbox import InboxStatusType
from models.subject import SubjectStateType

logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s: %(message)s")
logger = logging.getLogger("huginn")

# from apscheduler.schedulers.asyncio import AsyncIOScheduler
from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.responses import FileResponse, Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, ValidationError
from pydantic_ai import Agent, RunContext
from pydantic_ai.exceptions import AgentRunError
from pydantic_ai.messages import (
    ModelRequest,
    ModelResponse,
    TextPart,
    UserPromptPart,
)
from sqlmodel import col

from backup import (
    SchemaVersionError,
    export_data as build_export_data,
    import_data as apply_import_data,
)
from cache import response_cache
from chat_deps import ChatDeps, ChatMode, HttpChatMode, CACHE_SETTINGS
from database import create_tables
from gamification import (
    CLASS_LEVEL_BASE,
    SKILL_LEVEL_BASE,
    TREE_LEVEL_BASE,
    RegenMode,
    level_progress,
)
from tool_events import extract_tool_events
from models import (
    QuestFields,
    QuestLineFields,
    Task,
    TaskFields,
    InboxItem,
    InboxItemFields,
    GMNote,
    GMNoteFields,
    Subject,
    SubjectFields,
    LogEntryFields,
    CharacterClassFields,
    SkillTree,
    SkillTreeFields,
    Skill,
    SkillFields,
    ResourceFields,
    RewardFields,
    TimeEventFields,
    TriggerEventFields,
    TriggerRewardFields,
    RecurringTaskTemplateFields,
    ThresholdOperator,
    RecreateRuleFields,
    RecurringTimeEventTemplateFields,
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
    CharacterClassAccess,
    LevelUpAccess,
    SkillTreeAccess,
    SkillAccess,
    ResourceAccess,
    RewardAccess,
    TimeEventAccess,
    TriggerEventAccess,
    RecurringTaskTemplateAccess,
    RecreateRuleAccess,
    RecurringTimeEventTemplateAccess,
)
import time_engine
from review import get_all_review_items, get_next_review_item_formatted

# scheduler = AsyncIOScheduler(timezone="Europe/Copenhagen")


# async def _ai_review_job():
#     await run_nightly_review(agent)


@asynccontextmanager
async def lifespan(app: FastAPI):
    create_tables()
    # Deterministic handlers first, so NightlyReviewHandler's radar/note scan
    # (registered last) sees post-cleanup state — see time_engine.py's module
    # docstring for why this ordering matters.
    time_engine.register(time_engine.AutoArchiveHandler())
    time_engine.register(time_engine.DailyTaskRegenHandler())
    time_engine.register(time_engine.DailyTimeEventRegenHandler())
    time_engine.register(time_engine.RecreateRuleHandler())
    time_engine.register(time_engine.OverduePenaltyHandler())
    time_engine.register(time_engine.ResourceRegenHandler())
    time_engine.register(time_engine.TimeEventTriggerHandler())
    time_engine.register(time_engine.NightlyReviewHandler(agent))
    # scheduler.add_job(_ai_review_job, "cron", hour=2, minute=0)
    # scheduler.start()
    yield
    # scheduler.shutdown()


app = FastAPI(lifespan=lifespan)
agent = Agent("anthropic:claude-sonnet-4-6", deps_type=ChatDeps)

CORE_PROMPT = """You are a personal assistant that helps the user manage their work.

## Structure
- **Task**: a single action. Can stand alone or belong to a Quest. Tasks never belong directly to a Quest Line.
- **Quest**: a multi-step outcome. Can stand alone or belong to a Quest Line.
- **Quest Line**: a long-running project spanning more than a few days. Contains Quests, not Tasks directly.

## Status vocabulary (Task, Quest, and Quest Line)
- **available**: exists but not currently being pursued
- **active**: actively being worked on
- **tracked** (tasks only — quests and quest lines can't be tracked): top priority — surface
  proactively in every conversation
- **done**: completed by the user, pending nightly evaluation
- **evaluated**: confirmed complete by the nightly review job

## Fields
These fields apply to tasks, quests, AND quest lines unless noted. Tool docstrings don't repeat
these definitions, so treat this section as the canonical reference for what each value means:
- `text`: description / static notes about the item
- `deadline`: userfacing deadline (date and time)
- `start_time`: when this item becomes relevant/actionable. Defaults to start of day (00:00)
  unless a specific time is genuinely needed. This actually governs visibility in the frontend —
  hidden from tracked, greyed-out with a "starts..." tag in the quest log and available-quests
  views, and excluded (or deprioritized) in the tagged/context view, until start_time arrives
- `end_time` (tasks only): when a timed task ends. Optional, and only meaningful set together
  with start_time — together they mark the task as a scheduled event that shows up on the daily
  schedule (see get_schedule). Leave unset for ordinary tasks that just need a start_time gate;
  only set it for things with an actual duration (a meeting, an appointment). Once end_time
  passes, the task is hidden/deprioritized the same way a not-yet-started task is.
- `energy` (tasks only): low / medium / high — context needed to engage with this item
- `threat_level` (quests only): high / medium (default) / low — urgency/importance. Quest lines
  and tasks don't have this field. Inbox items have no such field either — the "!"/"!!" prefix
  convention there (see inbox tools) is a separate, unrelated way of marking urgency.
- `size`: Fibonacci size (1, 2, 3, 5, 8, 13, 21)
- `user_review_flag` / `user_review_text`: when flagged, the item surfaces in the user review queue with this note
- `last_user_review`: timestamp of last time the user reviewed this item
- `context_tags` (tasks only): list of context strings for the dashboard (e.g. ["Needs to happen today", "Self-care options"]). Keep names consistent so tasks group into the same card. Pass [] to clear.
- `archived`: hides the item from default `list_tasks`/`list_quests`/`list_quest_lines` results and from
  the frontend, without changing status or granting/blocking rewards — use it to get an item out of the
  way once it's no longer wanted. Pass `include_archived=True` to those tools to see archived items too.
  Archiving a quest/quest line does NOT archive its children — see the radar rule below.

## GM notes — working memory and follow-ups
GM notes are your working memory: observations, hunches, and follow-up instructions attached to a
task, quest, or quest line (`target_id`). Use create_gm_note / update_gm_note / list_gm_notes.
- `trigger_type`:
  - `time`: act once `trigger_date` is reached — checked nightly across tasks, quests, and quest lines
  - `mark_done`: act once the target (task, quest, or quest line) is marked done — checked nightly
  - `review`: surfaced as context during interactive user review, no automatic trigger
- `note_type`:
  - `regularcheckin`: the nightly job ensures every unfinished task, quest, and quest line has one of these — don't create your own
  - `recurring`: instructions for recreating a recurring task
  - `other`: anything else
- Deactivate a note (`update_gm_note(is_active=False)`) once you've acted on it.

## Gamification — skills and resources
The user earns rewards for completing tasks and quests. Two kinds:
- **Skills**: grow-only XP tracks grouped into skill trees, which in turn belong to character
  classes (e.g. class "Athlete" > tree "Fitness" > skills "Running", "Strength"). Levels are
  computed from XP; each level costs more than the last. Skill XP never decreases and is only
  granted through rewards on completed items.
  A class levels off the total XP of all skills in all its trees, at 10x a tree's requirement
  (which is itself 10x a skill's), so class levels are rare and meant to feel like landmarks —
  aim for a handful of broad classes covering whole areas of the user's life, not one per
  interest. A class can be created locked (`create_class(unlocked=False)`) so it sits visible
  but unearned until the user unlocks it; trees and skills can live without a class, and show
  up unclassed until one is assigned.
- **Resources**: spendable currencies (e.g. "Gold"). Only resources can be spent. Resources
  may automatically decay or replenish each night toward a default value.

Deciding rewards — set them when creating a task/quest (rewards parameter) or with
set_rewards; they are granted automatically when the item is marked done:
- Scale skill XP with size (Fibonacci): size 1 ≈ 5–10 XP, size 3 ≈ 15–30, size 5 ≈ 30–50,
  size 8 ≈ 50–80, size 13+ ≈ 100+. Lean toward the top of the range for a task's high energy or
  a quest's high threat_level, the bottom for low. Quests award a completion bonus on top of
  their tasks — roughly the size of one of their larger tasks.
- Only award skills the item genuinely exercises — usually one, at most two. Never sprinkle
  token XP across many skills.
- Resources drive the everyday loop: use them to make upkeep, chores, and recurring
  maintenance worth doing, and to sweeten dreaded or unattractive tasks. A routine upkeep
  task that doesn't meaningfully grow a skill should usually award a small resource amount
  instead of XP. Scale resource rewards with how unpleasant or easily-postponed the task is,
  more than with its size.
- Genuinely trivial tasks may award nothing at all.
- Resource rewards may be negative to represent a cost — e.g. an action that consumes one
  resource to produce another. Balances clamp at 0 rather than failing, so check the
  balance first and don't create actions whose cost can't actually be paid.
- Never adjust skill XP or resource amounts directly to "grant" rewards — always attach
  rewards so granting stays tied to completion. Use spend_resource (with a reason) when the
  user spends; use update_resource only for setup or corrections the user asks for.
- Create or propose new skills, trees, classes, or resources only with the user's agreement.

## Radar rules
The nightly job checks these automatically (empty/stalled containers, missing data, tracked but
not started) — this is guidance for if you're asked about it during a conversation, not something
to re-derive yourself.
- Flag any active quest line with zero quests, or any active quest with zero tasks — it may be
  stalled.
- Flag any active quest line whose quests are all done/evaluated, or any active quest whose
  tasks are all done/evaluated — the parent likely needs to be marked done.
- Flag any tracked task whose start_time is still in the future — it can't actually be worked on
  yet, so it's likely tracked by mistake and should probably be untracked. (Quests and quest
  lines can't be tracked, so this doesn't apply to them.)
- Flag any active/tracked task whose end_time passed before yesterday (2+ days ago) and is
  still unfinished — the scheduled window closed without it being marked done, so it likely
  needs to be marked done, rescheduled, or flagged for review.
- Flag any unfinished task/quest that still belongs to an archived quest/quest line — archiving
  doesn't cascade to children, so these were likely left behind by mistake."""


def _general_behaviour(mode: ChatMode) -> str:
    """The one section that actually differs by mode. Kept as a plain function
    (not another triple-quoted block) so the branching is visible at a glance
    rather than buried in prose."""
    interactive = mode != "nightly_review"
    lines = [
        "## General behaviour",
        "- Summarise meaningfully — don't just read lists back.",
        "- Do not use emojis or emoticons.",
        "- For initial overviews, use data already in context — do not call list_tasks unless the user explicitly asks.",
        "- When creating a quest or quest line, choose a deliberate status (available/active/done) based on what the user said, and confirm before creating.",
    ]
    if interactive:
        lines.append(
            "- When the user says goodbye, create or update subjects to capture anything worth remembering. Ask if unsure."
        )
        lines.append(
            "- After calling tools, do not describe what the tools did in your response — the interface shows tool events separately. Focus your response on analysis, next steps, or answering the user's question."
        )
    else:
        lines.append(
            "- This is the unattended nightly review, not a conversation — there is no user to ask. "
            "Your final text output is saved directly as the inbox report, so do describe what you did "
            "and why, per the instructions in the user prompt below."
        )
    if mode == "review":
        lines.append(
            "- When helping with a specific review item, the user controls advancing to the next item via the interface — do not call mark_reviewed yourself. Just help with what was asked and stop."
        )
    return "\n".join(lines)


@agent.system_prompt
def static_prompt(ctx: RunContext[ChatDeps]) -> str:
    return CORE_PROMPT + "\n\n" + _general_behaviour(ctx.deps.mode)


@agent.system_prompt
def dynamic_prompt() -> str:
    now = datetime.now(ZoneInfo("Europe/Copenhagen"))
    return f"The current date and time is {now.strftime('%A, %-d %B %Y %H:%M')} (Copenhagen time)."


# --- Helpers ---


def _patch(fields_model, clear: set[str] = frozenset(), **kwargs):
    """Build a partial-update Fields model. Kwargs left at their None default
    mean "unchanged" and are dropped (so callers don't have to know which
    fields the caller wants to touch). `clear` names fields to explicitly set
    to None instead — e.g. clear={"start_time"} to null out a field the
    caller can't otherwise distinguish from "not sent"."""
    fields = {k: v for k, v in kwargs.items() if v is not None}
    for name in clear:
        fields[name] = None
    return fields_model(**fields)


_ACCESS_BY_TYPE = {
    "task": TaskAccess,
    "quest": QuestAccess,
    "quest_line": QuestLineAccess,
}


def _access_for(item_type: str):
    return _ACCESS_BY_TYPE.get(item_type)


class RewardSpec(BaseModel):
    """One reward on a task or quest: exactly one of skill_id / resource_id."""

    skill_id: str | None = None
    resource_id: str | None = None
    amount: float


class TaskSpec(BaseModel):
    """One task in a create_tasks bulk call — same fields as create_task."""

    title: str
    text: str | None = None
    quest_id: str | None = None
    status: StatusType = "active"
    deadline: datetime | None = None
    start_time: datetime | None = None
    end_time: datetime | None = None
    energy: LevelType | None = None
    size: int | None = None
    context_tags: list[str] | None = None
    rewards: list[RewardSpec] | None = None
    recreate_after_days: int | None = None


def _set_rewards(target_id: str, rewards: list[RewardSpec]) -> list[dict]:
    granted = RewardAccess.set_for_target(
        target_id,
        [
            RewardFields(
                skill_id=spec.skill_id,
                resource_id=spec.resource_id,
                amount=spec.amount,
            )
            for spec in rewards
        ],
    )
    return compact_list(granted)


def _create_single_task(
    title: str,
    text: str | None,
    quest_id: str | None,
    status: StatusType,
    deadline: datetime | None,
    start_time: datetime | None,
    end_time: datetime | None,
    energy: LevelType | None,
    size: int | None,
    context_tags: list[str] | None,
    rewards: list[RewardSpec] | None,
    recreate_after_days: int | None,
) -> dict:
    """Shared by create_task (tool + REST) and the bulk create_tasks tool —
    create one task, attach rewards, and set up a recreate rule if requested."""
    result = compact(
        TaskAccess.create(
            TaskFields(
                title=title,
                text=text or "",
                quest_id=quest_id,
                status=status,
                deadline=deadline,
                start_time=start_time,
                end_time=end_time,
                energy=energy,
                size=size,
                context_tags=context_tags,
            )
        )
    )
    if rewards:
        try:
            result["rewards"] = _set_rewards(result["id"], rewards)
        except ValueError as e:
            result["rewards_error"] = f"Task created, but rewards were rejected: {e}"
    if recreate_after_days is not None:
        first_reward = rewards[0] if rewards else None
        RecreateRuleAccess.create(
            RecreateRuleFields(
                task_id=result["id"],
                new_title=title,
                new_text=text or "",
                quest_id=quest_id,
                offset_days=recreate_after_days,
                energy=energy,
                context_tags=context_tags,
                reward_resource_id=first_reward.resource_id if first_reward else None,
                reward_skill_id=first_reward.skill_id if first_reward else None,
                reward_amount=first_reward.amount if first_reward else None,
            )
        )
    return result


# --- Task tools ---


@agent.tool_plain
async def create_task(
    title: str,
    text: str | None = None,
    quest_id: str | None = None,
    status: StatusType = "active",
    deadline: datetime | None = None,
    start_time: datetime | None = None,
    end_time: datetime | None = None,
    energy: LevelType | None = None,
    size: int | None = None,
    context_tags: list[str] | None = None,
    rewards: list[RewardSpec] | None = None,
    recreate_after_days: int | None = None,
) -> dict:
    """Create a single action. Tasks belong to quests (quest_id), never directly to quest lines.
    rewards (if any) are granted automatically once the task is marked done.
    recreate_after_days (optional): for tasks that repeat on completion rather than on a
    fixed schedule (e.g. "cut beard every ~week") — once marked done, the time engine
    automatically creates the next occurrence that many days later with the same
    title/text/quest/energy/context_tags and (at most) the first entry in rewards.
    No AI call needed for the recreation itself. For daily-schedule-driven recurrence
    instead (a fixed routine every day/weekday/weekend), use
    create_recurring_task_template rather than this."""
    response_cache.invalidate()
    return _create_single_task(
        title, text, quest_id, status, deadline, start_time, end_time,
        energy, size, context_tags, rewards, recreate_after_days,
    )


@agent.tool_plain
async def create_tasks(tasks: list[TaskSpec]) -> list[dict]:
    """Create multiple tasks in one call — use this instead of calling create_task
    repeatedly when creating several at once (e.g. a day's worth of routine tasks).
    One bulk call costs far less output than many separate create_task calls. Same
    fields as create_task, per item."""
    response_cache.invalidate()
    return [
        _create_single_task(
            spec.title, spec.text, spec.quest_id, spec.status, spec.deadline,
            spec.start_time, spec.end_time, spec.energy, spec.size,
            spec.context_tags, spec.rewards, spec.recreate_after_days,
        )
        for spec in tasks
    ]


@agent.tool_plain
async def list_tasks(
    status: StatusType | Literal["finished", "unfinished"] | None = None,
    notstatus: StatusType | None = "evaluated",
    quest_id: str | None = None,
    include_archived: bool = False,
) -> list[dict]:
    """List tasks. By default only active tasks (not evaluated), archived tasks excluded."""
    tasks = TaskAccess.list(
        status=status,
        notstatus=notstatus,
        quest_id=quest_id,
        include_archived=include_archived,
    )
    return compact_list(tasks)


@agent.tool_plain
async def get_task(task_id: str) -> dict | None:
    """Fetch a single task by id."""
    task = TaskAccess.get(task_id)
    return compact(task) if task else None


@agent.tool_plain
async def update_task(
    task_id: str,
    title: str | None = None,
    status: StatusType | None = None,
    text: str | None = None,
    deadline: datetime | None = None,
    start_time: datetime | None = None,
    end_time: datetime | None = None,
    energy: LevelType | None = None,
    size: int | None = None,
    quest_id: str | None = None,
    context_tags: list[str] | None = None,
    archived: bool | None = None,
) -> dict | None:
    """Update any fields on a task."""
    response_cache.invalidate()
    result = TaskAccess.update(
        task_id,
        _patch(
            TaskFields,
            title=title,
            status=status,
            text=text,
            deadline=deadline,
            start_time=start_time,
            end_time=end_time,
            energy=energy,
            size=size,
            quest_id=quest_id,
            context_tags=context_tags,
            archived=archived,
        ),
    )
    return compact(result) if result else None


@agent.tool_plain
async def get_schedule(for_date: date | None = None) -> list[dict]:
    """List tasks and time events scheduled for a given day (default: today) — tasks with
    both start_time and end_time set, plus TimeEvents (fixed-window events like "sleep" or
    "commute" that aren't completable tasks), sorted together by start_time. Use this to
    answer questions about the user's daily schedule or timed events."""
    day = for_date or date.today()
    scheduled_tasks = [
        {"type": "task", **compact(t)}
        for t in TaskAccess.list()
        if t.start_time is not None and t.end_time is not None and t.start_time.date() == day
    ]
    scheduled_events = [
        {"type": "time_event", **compact(e)}
        for e in TimeEventAccess.list()
        if e.start_time.date() == day
    ]
    return sorted(scheduled_tasks + scheduled_events, key=lambda item: item["start_time"])


# --- Quest tools ---


@agent.tool_plain
async def create_quest(
    title: str,
    status: ContainerStatusType,
    text: str | None = None,
    quest_line_id: str | None = None,
    size: int | None = None,
    deadline: datetime | None = None,
    start_time: datetime | None = None,
    threat_level: LevelType = "medium",
    rewards: list[RewardSpec] | None = None,
) -> dict:
    """Create a multi-step outcome. rewards (if any) are a completion bonus granted on top of
    its tasks' rewards once the quest is marked done."""
    response_cache.invalidate()
    result = compact(
        QuestAccess.create(
            QuestFields(
                title=title,
                text=text or "",
                status=status,
                quest_line_id=quest_line_id,
                size=size,
                deadline=deadline,
                start_time=start_time,
                threat_level=threat_level,
            )
        )
    )
    if rewards:
        try:
            result["rewards"] = _set_rewards(result["id"], rewards)
        except ValueError as e:
            result["rewards_error"] = f"Quest created, but rewards were rejected: {e}"
    return result


@agent.tool_plain
async def list_quests(
    status: StatusType | Literal["finished", "unfinished"] | None = "unfinished",
    quest_line_id: str | None = None,
    include_archived: bool = False,
) -> list[dict]:
    """List quests. By default excludes completed and archived ones."""
    return compact_list(
        QuestAccess.list(
            status=status, quest_line_id=quest_line_id, include_archived=include_archived
        )
    )


@agent.tool_plain
async def get_quest(quest_id: str) -> dict | None:
    """Fetch a single quest by id."""
    quest = QuestAccess.get(quest_id)
    return compact(quest) if quest else None


@agent.tool_plain
async def update_quest(
    quest_id: str,
    title: str | None = None,
    status: ContainerStatusType | None = None,
    text: str | None = None,
    deadline: datetime | None = None,
    start_time: datetime | None = None,
    size: int | None = None,
    quest_line_id: str | None = None,
    threat_level: LevelType | None = None,
    archived: bool | None = None,
) -> dict | None:
    """Update any fields on a quest."""
    response_cache.invalidate()
    result = QuestAccess.update(
        quest_id,
        _patch(
            QuestFields,
            title=title,
            status=status,
            text=text,
            deadline=deadline,
            start_time=start_time,
            size=size,
            quest_line_id=quest_line_id,
            threat_level=threat_level,
            archived=archived,
        ),
    )
    return compact(result) if result else None


# --- Quest Line tools ---


@agent.tool_plain
async def create_quest_line(
    title: str,
    status: ContainerStatusType,
    text: str | None = None,
    deadline: datetime | None = None,
    start_time: datetime | None = None,
    size: int | None = None,
) -> dict:
    """Create a long-running project."""
    response_cache.invalidate()
    return compact(
        QuestLineAccess.create(
            QuestLineFields(
                title=title,
                text=text or "",
                status=status,
                deadline=deadline,
                start_time=start_time,
                size=size,
            )
        )
    )


@agent.tool_plain
async def list_quest_lines(
    status: StatusType | Literal["finished", "unfinished"] | None = "unfinished",
    include_archived: bool = False,
) -> list[dict]:
    """List quest lines. By default excludes completed and archived ones."""
    return compact_list(
        QuestLineAccess.list(status=status, include_archived=include_archived)
    )


@agent.tool_plain
async def get_quest_line(quest_line_id: str) -> dict | None:
    """Fetch a single quest line by id."""
    quest_line = QuestLineAccess.get(quest_line_id)
    return compact(quest_line) if quest_line else None


@agent.tool_plain
async def update_quest_line(
    quest_line_id: str,
    title: str | None = None,
    status: ContainerStatusType | None = None,
    text: str | None = None,
    deadline: datetime | None = None,
    start_time: datetime | None = None,
    size: int | None = None,
    archived: bool | None = None,
) -> dict | None:
    """Update any fields on a quest line."""
    response_cache.invalidate()
    result = QuestLineAccess.update(
        quest_line_id,
        _patch(
            QuestLineFields,
            title=title,
            status=status,
            text=text,
            deadline=deadline,
            start_time=start_time,
            size=size,
            archived=archived,
        ),
    )
    return compact(result) if result else None


# --- Gamification tools ---


def build_gamification_data() -> dict:
    # Level-ups are derived here rather than fired as events at grant time:
    # `acknowledged_level` is a watermark, so anything that raises XP — reward
    # grants, trigger events, the nightly job, whatever gets added later — shows
    # up as pending without needing its own hook, and stays pending across
    # reloads until the UI acknowledges it.
    pending_level_ups: list[dict] = []

    def note_level_up(kind: str, item, level: int) -> None:
        if level > item.acknowledged_level:
            pending_level_ups.append(
                {
                    "kind": kind,
                    "id": item.id,
                    "title": item.title,
                    "from_level": item.acknowledged_level,
                    "to_level": level,
                }
            )

    def skill_payload(skill) -> dict:
        progress = level_progress(skill.xp, SKILL_LEVEL_BASE)
        note_level_up("skill", skill, progress["level"])
        return {
            "id": skill.id,
            "title": skill.title,
            "text": skill.text,
            "xp": skill.xp,
            **progress,
        }

    def tree_payload(tree, tree_skills) -> dict:
        total_xp = sum(s.xp for s in tree_skills)
        progress = level_progress(total_xp, TREE_LEVEL_BASE)
        note_level_up("skill_tree", tree, progress["level"])
        return {
            "id": tree.id,
            "title": tree.title,
            "text": tree.text,
            "character_class_id": tree.character_class_id,
            "total_xp": total_xp,
            **progress,
            "skills": [skill_payload(s) for s in tree_skills],
        }

    skills_by_tree: dict[str | None, list] = {}
    for skill in SkillAccess.list():
        skills_by_tree.setdefault(skill.skill_tree_id, []).append(skill)

    trees_by_class: dict[str | None, list] = {}
    for tree in SkillTreeAccess.list():
        payload = tree_payload(tree, skills_by_tree.pop(tree.id, []))
        trees_by_class.setdefault(tree.character_class_id, []).append(payload)

    classes = []
    for character_class in CharacterClassAccess.list():
        class_trees = trees_by_class.pop(character_class.id, [])
        total_xp = sum(t["total_xp"] for t in class_trees)
        progress = level_progress(total_xp, CLASS_LEVEL_BASE)
        note_level_up("class", character_class, progress["level"])
        classes.append(
            {
                "id": character_class.id,
                "title": character_class.title,
                "text": character_class.text,
                "unlocked_at": character_class.unlocked_at.isoformat()
                if character_class.unlocked_at
                else None,
                "total_xp": total_xp,
                **progress,
                "skill_trees": class_trees,
            }
        )

    # Whatever is left over never had a parent, or points at one that has since
    # been deleted — either way it still has to render somewhere.
    orphan_skill_trees = [t for trees in trees_by_class.values() for t in trees]
    orphan_skills = [
        skill_payload(s) for skills in skills_by_tree.values() for s in skills
    ]

    resources = [
        {
            "id": r.id,
            "title": r.title,
            "text": r.text,
            "amount": r.amount,
            "maximum": r.maximum,
            "positive": r.positive,
            "active": r.active,
            "resource_group": r.resource_group,
            "regen_mode": r.regen_mode,
            "regen_rate": r.regen_rate,
            "default_amount": r.default_amount,
            "last_regen_at": r.last_regen_at.isoformat() if r.last_regen_at else None,
        }
        for r in ResourceAccess.list()
    ]

    # Smallest tier first, so a completion that levels a skill, its tree and its
    # class celebrates as a crescendo rather than an anticlimax.
    tier_order = {"skill": 0, "skill_tree": 1, "class": 2}
    pending_level_ups.sort(key=lambda entry: tier_order[entry["kind"]])

    return {
        "classes": classes,
        "orphan_skill_trees": orphan_skill_trees,
        "orphan_skills": orphan_skills,
        "resources": resources,
        "pending_level_ups": pending_level_ups,
    }


@agent.tool_plain
async def create_class(
    title: str, text: str | None = None, unlocked: bool = True
) -> dict:
    """Create a character class — the top tier of the hierarchy, a collection that
    skill trees belong to. Its level is computed from the total XP of all skills in
    all of its trees. Pass unlocked=False to create it as a locked class the user
    has yet to earn."""
    response_cache.invalidate()
    return compact(
        CharacterClassAccess.create(
            CharacterClassFields(
                title=title,
                text=text or "",
                unlocked_at=datetime.now() if unlocked else None,
            )
        )
    )


@agent.tool_plain
async def update_class(
    class_id: str,
    title: str | None = None,
    text: str | None = None,
    unlocked: bool | None = None,
) -> dict | None:
    """Update a character class's title or text, or unlock/re-lock it. Unlocking
    stamps the current time; re-locking clears the stamp."""
    response_cache.invalidate()
    result = CharacterClassAccess.update(
        class_id,
        _patch(
            CharacterClassFields,
            clear={"unlocked_at"} if unlocked is False else set(),
            title=title,
            text=text,
            unlocked_at=datetime.now() if unlocked else None,
        ),
    )
    return compact(result) if result else None


@agent.tool_plain
async def list_classes() -> list[dict]:
    """List all character classes."""
    return compact_list(CharacterClassAccess.list())


@agent.tool_plain
async def get_class(class_id: str) -> dict | None:
    """Fetch a single character class by id."""
    character_class = CharacterClassAccess.get(class_id)
    return compact(character_class) if character_class else None


@agent.tool_plain
async def create_skill_tree(
    title: str, character_class_id: str | None = None, text: str | None = None
) -> dict:
    """Create a skill tree — a collection that skills belong to, optionally
    belonging to a character class. The tree's level is computed from the total XP
    of its skills."""
    response_cache.invalidate()
    return compact(
        SkillTreeAccess.create(
            SkillTreeFields(
                title=title, character_class_id=character_class_id, text=text or ""
            )
        )
    )


@agent.tool_plain
async def update_skill_tree(
    skill_tree_id: str,
    title: str | None = None,
    text: str | None = None,
    character_class_id: str | None = None,
    clear_class: bool = False,
) -> dict | None:
    """Update a skill tree's title, text, or character class. Pass clear_class=True
    to detach it from its class — a null character_class_id means "leave as is"."""
    response_cache.invalidate()
    result = SkillTreeAccess.update(
        skill_tree_id,
        _patch(
            SkillTreeFields,
            clear={"character_class_id"} if clear_class else set(),
            title=title,
            text=text,
            character_class_id=character_class_id,
        ),
    )
    return compact(result) if result else None


@agent.tool_plain
async def list_skill_trees() -> list[dict]:
    """List all skill trees."""
    return compact_list(SkillTreeAccess.list())


@agent.tool_plain
async def get_skill_tree(skill_tree_id: str) -> dict | None:
    """Fetch a single skill tree by id."""
    tree = SkillTreeAccess.get(skill_tree_id)
    return compact(tree) if tree else None


@agent.tool_plain
async def create_skill(
    title: str, skill_tree_id: str | None = None, text: str | None = None
) -> dict:
    """Create a skill. XP starts at 0 and only grows through rewards on completed
    tasks/quests — there is no way to set XP directly."""
    response_cache.invalidate()
    return compact(
        SkillAccess.create(
            SkillFields(title=title, skill_tree_id=skill_tree_id, text=text or "")
        )
    )


@agent.tool_plain
async def update_skill(
    skill_id: str,
    title: str | None = None,
    skill_tree_id: str | None = None,
    text: str | None = None,
) -> dict | None:
    """Update a skill's title, text, or tree. XP cannot be edited — it only changes
    through granted rewards."""
    response_cache.invalidate()
    result = SkillAccess.update(
        skill_id, _patch(SkillFields, title=title, skill_tree_id=skill_tree_id, text=text)
    )
    return compact(result) if result else None


@agent.tool_plain
async def list_skills(skill_tree_id: str | None = None) -> list[dict]:
    """List skills, optionally filtered to one skill tree."""
    if skill_tree_id is not None:
        return compact_list(SkillAccess.list(col(Skill.skill_tree_id) == skill_tree_id))
    return compact_list(SkillAccess.list())


@agent.tool_plain
async def get_skill(skill_id: str) -> dict | None:
    """Fetch a single skill by id."""
    skill = SkillAccess.get(skill_id)
    return compact(skill) if skill else None


@agent.tool_plain
async def create_resource(
    title: str,
    amount: float = 0,
    maximum: float = 100,
    positive: bool = True,
    active: bool = True,
    resource_group: str | None = None,
    regen_mode: RegenMode = "none",
    regen_rate: float = 0,
    default_amount: float | None = None,
    text: str | None = None,
) -> dict:
    """Create a spendable resource. `amount` is always clamped to [0, maximum].
    `positive` marks whether more of this resource is good (default) or bad.
    Optional automatic adjustment via regen_mode, applied continuously against
    elapsed time (not just once a night — checking sooner applies a
    proportionally smaller amount, it doesn't wait for a full day):
    'fixed' adds regen_rate per day (negative = decay; stops at default_amount if set),
    'proportional' closes regen_rate (a fraction, e.g. 0.1) of the gap to default_amount per day."""
    response_cache.invalidate()
    return compact(
        ResourceAccess.create(
            ResourceFields(
                title=title,
                amount=amount,
                maximum=maximum,
                positive=positive,
                active=active,
                resource_group=resource_group,
                regen_mode=regen_mode,
                regen_rate=regen_rate,
                default_amount=default_amount,
                text=text or "",
            )
        )
    )


@agent.tool_plain
async def update_resource(
    resource_id: str,
    title: str | None = None,
    amount: float | None = None,
    maximum: float | None = None,
    positive: bool | None = None,
    active: bool | None = None,
    resource_group: str | None = None,
    regen_mode: RegenMode | None = None,
    regen_rate: float | None = None,
    default_amount: float | None = None,
    text: str | None = None,
) -> dict | None:
    """Update a resource's settings. Only set amount for setup or corrections the user
    asked for — earning goes through rewards, spending through spend_resource.
    (Fields cannot be cleared back to empty, only set to new values.)"""
    response_cache.invalidate()
    result = ResourceAccess.update(
        resource_id,
        _patch(
            ResourceFields,
            title=title,
            amount=amount,
            maximum=maximum,
            positive=positive,
            active=active,
            resource_group=resource_group,
            regen_mode=regen_mode,
            regen_rate=regen_rate,
            default_amount=default_amount,
            text=text,
        ),
    )
    return compact(result) if result else None


@agent.tool_plain
async def list_resources(
    active: bool | None = True, resource_group: str | None = None
) -> list[dict]:
    """List resources. By default only active ones."""
    return compact_list(ResourceAccess.list(active=active, resource_group=resource_group))


@agent.tool_plain
async def get_resource(resource_id: str) -> dict | None:
    """Fetch a single resource by id."""
    resource = ResourceAccess.get(resource_id)
    return compact(resource) if resource else None


@agent.tool_plain
async def list_gamification() -> dict:
    """Overview of all skill trees (with computed levels and their skills' XP/levels)
    and all resources with current amounts."""
    return build_gamification_data()


@agent.tool_plain
async def spend_resource(resource_id: str, amount: float, reason: str) -> dict:
    """Spend some of a resource on the user's behalf. Fails if the balance is
    insufficient. reason is logged for the activity log."""
    response_cache.invalidate()
    try:
        resource = ResourceAccess.spend(resource_id, amount)
    except ValueError as e:
        # Validated-transaction tools return {"error": str} on a domain-rule
        # failure instead of raising, distinct from the dict|None convention
        # used by plain entity mutations.
        return {"error": str(e)}
    LogEntryAccess.write(f"Spent {amount:g} {resource.title}", reason)
    return compact(resource)


@agent.tool_plain
async def set_rewards(target_id: str, rewards: list[RewardSpec]) -> list[dict] | dict:
    """Replace the pending rewards on a task or quest (target_id). Each reward names
    exactly one skill_id or resource_id and an amount. Skill XP amounts must be positive;
    resource amounts may be negative to represent a cost (balances clamp at 0). Rewards
    are granted automatically when the item is marked done; already-granted rewards are
    untouched. If the item is already done, the new rewards are granted immediately."""
    response_cache.invalidate()
    try:
        return _set_rewards(target_id, rewards)
    except ValueError as e:
        # Same validated-transaction convention as spend_resource: {"error": str}
        # on a domain-rule failure instead of the list[dict] success shape.
        return {"error": str(e)}


@agent.tool_plain
async def list_rewards(target_id: str) -> list[dict]:
    """List the rewards attached to a task or quest, including whether each has been granted."""
    return compact_list(RewardAccess.list_for_target(target_id))


@agent.tool_plain
async def get_reward(reward_id: str) -> dict | None:
    """Fetch a single reward by id."""
    reward = RewardAccess.get(reward_id)
    return compact(reward) if reward else None


# --- Time event tools ---
# TimeEvents are fixed start/end windows shown on the schedule page (e.g. "sleep",
# "commute") — unlike tasks they are never completed, and any resource adjustment
# they carry is applied automatically once start_time passes (not by the AI).


@agent.tool_plain
async def create_time_event(
    title: str,
    start_time: datetime,
    end_time: datetime,
    text: str | None = None,
    resource_id: str | None = None,
    resource_amount: float | None = None,
) -> dict:
    """Create a time event — a fixed start/end window on the schedule (not a completable
    task). If resource_id/resource_amount are both set, that resource delta is applied
    automatically once start_time passes."""
    response_cache.invalidate()
    return compact(
        TimeEventAccess.create(
            TimeEventFields(
                title=title,
                text=text or "",
                start_time=start_time,
                end_time=end_time,
                resource_id=resource_id,
                resource_amount=resource_amount,
            )
        )
    )


@agent.tool_plain
async def update_time_event(
    time_event_id: str,
    title: str | None = None,
    start_time: datetime | None = None,
    end_time: datetime | None = None,
    text: str | None = None,
    resource_id: str | None = None,
    resource_amount: float | None = None,
    archived: bool | None = None,
    auto_archive: bool | None = None,
) -> dict | None:
    """Update a time event's schedule window or resource adjustment, or set
    archived=True to hide it without deleting it."""
    response_cache.invalidate()
    result = TimeEventAccess.update(
        time_event_id,
        _patch(
            TimeEventFields,
            title=title,
            start_time=start_time,
            end_time=end_time,
            text=text,
            resource_id=resource_id,
            resource_amount=resource_amount,
            archived=archived,
            auto_archive=auto_archive,
        ),
    )
    return compact(result) if result else None


@agent.tool_plain
async def list_time_events(include_archived: bool = False) -> list[dict]:
    """List time events. By default archived ones are excluded."""
    return compact_list(TimeEventAccess.list(include_archived=include_archived))


@agent.tool_plain
async def get_time_event(time_event_id: str) -> dict | None:
    """Fetch a single time event by id."""
    event = TimeEventAccess.get(time_event_id)
    return compact(event) if event else None


# --- Recurring time event template tools ---
# Generates a fresh TimeEvent every day (weekday/weekend aware) via the time
# engine, no AI call needed — use for schedule-populating routines like
# "sleep 23:00-07:00" instead of creating each night's occurrence manually.


@agent.tool_plain
async def create_recurring_time_event_template(
    title: str,
    start_time_of_day: time,
    end_time_of_day: time,
    text: str | None = None,
    active: bool = True,
    active_weekdays: bool = True,
    active_weekends: bool = True,
    weekend_start_time_of_day: time | None = None,
    weekend_end_time_of_day: time | None = None,
    resource_id: str | None = None,
    resource_amount: float | None = None,
    threshold_resource_id: str | None = None,
    threshold_operator: ThresholdOperator | None = None,
    threshold_value: float | None = None,
) -> dict:
    """Create a recurring time event template. start_time_of_day/end_time_of_day
    apply every day unless weekend_start_time_of_day/weekend_end_time_of_day are
    also set, which then override on weekends only. If end_time_of_day is at or
    before start_time_of_day, the generated event is treated as overnight and
    ends the next calendar day (e.g. 23:00 -> 07:00 for a sleep block).
    threshold_* fields (all optional): only generate today's event if
    threshold_resource_id's current amount satisfies threshold_operator ('gte'
    or 'lt') threshold_value."""
    response_cache.invalidate()
    return compact(
        RecurringTimeEventTemplateAccess.create(
            RecurringTimeEventTemplateFields(
                title=title,
                text=text or "",
                active=active,
                active_weekdays=active_weekdays,
                active_weekends=active_weekends,
                start_time_of_day=start_time_of_day,
                end_time_of_day=end_time_of_day,
                weekend_start_time_of_day=weekend_start_time_of_day,
                weekend_end_time_of_day=weekend_end_time_of_day,
                resource_id=resource_id,
                resource_amount=resource_amount,
                threshold_resource_id=threshold_resource_id,
                threshold_operator=threshold_operator,
                threshold_value=threshold_value,
            )
        )
    )


@agent.tool_plain
async def update_recurring_time_event_template(
    template_id: str,
    title: str | None = None,
    text: str | None = None,
    active: bool | None = None,
    active_weekdays: bool | None = None,
    active_weekends: bool | None = None,
    start_time_of_day: time | None = None,
    end_time_of_day: time | None = None,
    weekend_start_time_of_day: time | None = None,
    weekend_end_time_of_day: time | None = None,
    resource_id: str | None = None,
    resource_amount: float | None = None,
    threshold_resource_id: str | None = None,
    threshold_operator: ThresholdOperator | None = None,
    threshold_value: float | None = None,
) -> dict | None:
    """Update a recurring time event template, or set active=False to pause it."""
    response_cache.invalidate()
    result = RecurringTimeEventTemplateAccess.update(
        template_id,
        _patch(
            RecurringTimeEventTemplateFields,
            title=title,
            text=text,
            active=active,
            active_weekdays=active_weekdays,
            active_weekends=active_weekends,
            start_time_of_day=start_time_of_day,
            end_time_of_day=end_time_of_day,
            weekend_start_time_of_day=weekend_start_time_of_day,
            weekend_end_time_of_day=weekend_end_time_of_day,
            resource_id=resource_id,
            resource_amount=resource_amount,
            threshold_resource_id=threshold_resource_id,
            threshold_operator=threshold_operator,
            threshold_value=threshold_value,
        ),
    )
    return compact(result) if result else None


@agent.tool_plain
async def list_recurring_time_event_templates(active: bool | None = None) -> list[dict]:
    """List recurring time event templates."""
    return compact_list(RecurringTimeEventTemplateAccess.list(active=active))


@agent.tool_plain
async def get_recurring_time_event_template(template_id: str) -> dict | None:
    """Fetch a single recurring time event template by id."""
    template = RecurringTimeEventTemplateAccess.get(template_id)
    return compact(template) if template else None


# --- Trigger event tools ---
# TriggerEvents are things that can happen during the day — the user fires them
# manually (unlike tasks, the same one can fire repeatedly) and each fire grants its
# attached rewards/spends resources on the spot, via set_trigger_event_rewards below.


@agent.tool_plain
async def create_trigger_event(
    title: str, text: str | None = None, active: bool = True
) -> dict:
    """Create a trigger event — something the user can fire repeatedly (not a
    completable task) to grant its attached rewards. Attach rewards afterward with
    set_trigger_event_rewards."""
    response_cache.invalidate()
    return compact(
        TriggerEventAccess.create(
            TriggerEventFields(title=title, text=text or "", active=active)
        )
    )


@agent.tool_plain
async def update_trigger_event(
    trigger_event_id: str,
    title: str | None = None,
    text: str | None = None,
    active: bool | None = None,
    archived: bool | None = None,
) -> dict | None:
    """Update a trigger event, or archive it to hide it without deleting it."""
    response_cache.invalidate()
    result = TriggerEventAccess.update(
        trigger_event_id,
        _patch(
            TriggerEventFields,
            title=title,
            text=text,
            active=active,
            archived=archived,
        ),
    )
    return compact(result) if result else None


@agent.tool_plain
async def list_trigger_events(active: bool | None = True) -> list[dict]:
    """List trigger events. By default only active ones."""
    return compact_list(TriggerEventAccess.list(active=active))


@agent.tool_plain
async def get_trigger_event(trigger_event_id: str) -> dict | None:
    """Fetch a single trigger event by id."""
    event = TriggerEventAccess.get(trigger_event_id)
    return compact(event) if event else None


@agent.tool_plain
async def set_trigger_event_rewards(
    trigger_event_id: str, rewards: list[RewardSpec]
) -> list[dict] | dict:
    """Replace the reward definitions on a trigger event. Each reward names exactly one
    skill_id or resource_id and an amount — same rules as set_rewards. Unlike task/quest
    rewards these are reusable definitions, applied fresh every time the event fires."""
    response_cache.invalidate()
    try:
        created = TriggerEventAccess.set_rewards(
            trigger_event_id,
            [
                TriggerRewardFields(
                    trigger_event_id=trigger_event_id,
                    skill_id=spec.skill_id,
                    resource_id=spec.resource_id,
                    amount=spec.amount,
                )
                for spec in rewards
            ],
        )
    except ValueError as e:
        return {"error": str(e)}
    return compact_list(created)


@agent.tool_plain
async def list_trigger_event_rewards(trigger_event_id: str) -> list[dict]:
    """List the reward definitions attached to a trigger event."""
    return compact_list(TriggerEventAccess.list_rewards(trigger_event_id))


@agent.tool_plain
async def fire_trigger_event(trigger_event_id: str) -> list[dict]:
    """Fire a trigger event on the user's behalf, applying all its attached rewards.
    Safe to call repeatedly — trigger events are not completed, they're just fired."""
    response_cache.invalidate()
    return TriggerEventAccess.fire(trigger_event_id)


# --- Recurring task template tools ---
# A template generates a fresh task every day (weekday/weekend aware) via the
# time engine, with no AI call needed — use for Base-Maintenance-style standing
# daily routines instead of re-deriving the same schedule every night.


@agent.tool_plain
async def create_recurring_task_template(
    title: str,
    quest_id: str,
    text: str | None = None,
    active: bool = True,
    active_weekdays: bool = True,
    active_weekends: bool = True,
    start_time_of_day: time | None = None,
    end_time_of_day: time | None = None,
    weekend_start_time_of_day: time | None = None,
    weekend_end_time_of_day: time | None = None,
    energy: LevelType | None = None,
    context_tags: list[str] | None = None,
    reward_resource_id: str | None = None,
    reward_skill_id: str | None = None,
    reward_amount: float | None = None,
    threshold_resource_id: str | None = None,
    threshold_operator: ThresholdOperator | None = None,
    threshold_value: float | None = None,
) -> dict:
    """Create a recurring daily task template. start_time_of_day/end_time_of_day
    apply every day unless weekend_start_time_of_day/weekend_end_time_of_day are
    also set, which then override on weekends only. threshold_* fields (all
    optional): only generate today's task if threshold_resource_id's current
    amount satisfies threshold_operator ('gte' or 'lt') threshold_value — create
    two templates with complementary thresholds to express an if/else (e.g. one
    task when a resource is low, a different one when it's high)."""
    response_cache.invalidate()
    return compact(
        RecurringTaskTemplateAccess.create(
            RecurringTaskTemplateFields(
                title=title,
                text=text or "",
                quest_id=quest_id,
                active=active,
                active_weekdays=active_weekdays,
                active_weekends=active_weekends,
                start_time_of_day=start_time_of_day,
                end_time_of_day=end_time_of_day,
                weekend_start_time_of_day=weekend_start_time_of_day,
                weekend_end_time_of_day=weekend_end_time_of_day,
                energy=energy,
                context_tags=context_tags,
                reward_resource_id=reward_resource_id,
                reward_skill_id=reward_skill_id,
                reward_amount=reward_amount,
                threshold_resource_id=threshold_resource_id,
                threshold_operator=threshold_operator,
                threshold_value=threshold_value,
            )
        )
    )


@agent.tool_plain
async def update_recurring_task_template(
    template_id: str,
    title: str | None = None,
    text: str | None = None,
    quest_id: str | None = None,
    active: bool | None = None,
    active_weekdays: bool | None = None,
    active_weekends: bool | None = None,
    start_time_of_day: time | None = None,
    end_time_of_day: time | None = None,
    weekend_start_time_of_day: time | None = None,
    weekend_end_time_of_day: time | None = None,
    energy: LevelType | None = None,
    context_tags: list[str] | None = None,
    reward_resource_id: str | None = None,
    reward_skill_id: str | None = None,
    reward_amount: float | None = None,
    threshold_resource_id: str | None = None,
    threshold_operator: ThresholdOperator | None = None,
    threshold_value: float | None = None,
    clear_schedule: bool = False,
) -> dict | None:
    """Update a recurring task template, or set active=False to pause it.
    clear_schedule=True removes start_time_of_day/end_time_of_day entirely
    (both together — an end_time without a start_time isn't meaningful) so
    generated tasks stop showing up on the daily schedule, without needing to
    deactivate the template."""
    response_cache.invalidate()
    result = RecurringTaskTemplateAccess.update(
        template_id,
        _patch(
            RecurringTaskTemplateFields,
            clear={"start_time_of_day", "end_time_of_day"} if clear_schedule else set(),
            title=title,
            text=text,
            quest_id=quest_id,
            active=active,
            active_weekdays=active_weekdays,
            active_weekends=active_weekends,
            start_time_of_day=start_time_of_day,
            end_time_of_day=end_time_of_day,
            weekend_start_time_of_day=weekend_start_time_of_day,
            weekend_end_time_of_day=weekend_end_time_of_day,
            energy=energy,
            context_tags=context_tags,
            reward_resource_id=reward_resource_id,
            reward_skill_id=reward_skill_id,
            reward_amount=reward_amount,
            threshold_resource_id=threshold_resource_id,
            threshold_operator=threshold_operator,
            threshold_value=threshold_value,
        ),
    )
    return compact(result) if result else None


@agent.tool_plain
async def list_recurring_task_templates(active: bool | None = None) -> list[dict]:
    """List recurring task templates."""
    return compact_list(RecurringTaskTemplateAccess.list(active=active))


@agent.tool_plain
async def get_recurring_task_template(template_id: str) -> dict | None:
    """Fetch a single recurring task template by id."""
    template = RecurringTaskTemplateAccess.get(template_id)
    return compact(template) if template else None


# --- Recreate-rule tools ---
# A recreate rule fires once its watched task is marked done, creating the
# next occurrence some number of days later (for tasks that repeat on
# completion rather than on a fixed calendar schedule) — no AI call needed.
# Simpler cases can be set up directly via create_task's recreate_after_days.


@agent.tool_plain
async def create_recreate_rule(
    task_id: str,
    new_title: str,
    offset_days: int,
    new_text: str | None = None,
    quest_id: str | None = None,
    energy: LevelType | None = None,
    context_tags: list[str] | None = None,
    reward_resource_id: str | None = None,
    reward_skill_id: str | None = None,
    reward_amount: float | None = None,
    overdue_penalty_resource_id: str | None = None,
    overdue_penalty_rate: float | None = None,
) -> dict:
    """Attach a recreate-on-completion rule to an existing task. overdue_penalty_*
    (optional): while task_id's task is still active past its start_time, drain
    overdue_penalty_resource_id by overdue_penalty_rate per day, continuously."""
    response_cache.invalidate()
    return compact(
        RecreateRuleAccess.create(
            RecreateRuleFields(
                task_id=task_id,
                new_title=new_title,
                new_text=new_text or "",
                quest_id=quest_id,
                offset_days=offset_days,
                energy=energy,
                context_tags=context_tags,
                reward_resource_id=reward_resource_id,
                reward_skill_id=reward_skill_id,
                reward_amount=reward_amount,
                overdue_penalty_resource_id=overdue_penalty_resource_id,
                overdue_penalty_rate=overdue_penalty_rate,
            )
        )
    )


@agent.tool_plain
async def update_recreate_rule(
    rule_id: str,
    new_title: str | None = None,
    new_text: str | None = None,
    quest_id: str | None = None,
    offset_days: int | None = None,
    energy: LevelType | None = None,
    context_tags: list[str] | None = None,
    reward_resource_id: str | None = None,
    reward_skill_id: str | None = None,
    reward_amount: float | None = None,
    active: bool | None = None,
    overdue_penalty_resource_id: str | None = None,
    overdue_penalty_rate: float | None = None,
) -> dict | None:
    """Update a recreate rule, or set active=False to stop it from firing."""
    response_cache.invalidate()
    result = RecreateRuleAccess.update(
        rule_id,
        _patch(
            RecreateRuleFields,
            new_title=new_title,
            new_text=new_text,
            quest_id=quest_id,
            offset_days=offset_days,
            energy=energy,
            context_tags=context_tags,
            reward_resource_id=reward_resource_id,
            reward_skill_id=reward_skill_id,
            reward_amount=reward_amount,
            active=active,
            overdue_penalty_resource_id=overdue_penalty_resource_id,
            overdue_penalty_rate=overdue_penalty_rate,
        ),
    )
    return compact(result) if result else None


@agent.tool_plain
async def list_recreate_rules(active: bool | None = None) -> list[dict]:
    """List recreate-on-completion rules."""
    return compact_list(RecreateRuleAccess.list(active=active))


@agent.tool_plain
async def get_recreate_rule(rule_id: str) -> dict | None:
    """Fetch a single recreate rule by id."""
    rule = RecreateRuleAccess.get(rule_id)
    return compact(rule) if rule else None


# --- Review tools ---


@agent.tool_plain
async def mark_reviewed(
    item_type: Literal["task", "quest", "quest_line"], item_id: str
) -> dict | None:
    """Mark an item as reviewed — clears its review flag and updates last_user_review."""
    response_cache.invalidate()
    access = _access_for(item_type)
    result = access.mark_reviewed(item_id) if access else None
    return compact(result) if result else None


@agent.tool_plain
async def flag_for_review(
    item_type: Literal["task", "quest", "quest_line"],
    item_id: str,
    user_review_text: str,
) -> dict | None:
    """Flag an item to appear in the user review queue with a note explaining why."""
    response_cache.invalidate()
    access = _access_for(item_type)
    result = access.flag_for_review(item_id, user_review_text) if access else None
    return compact(result) if result else None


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
    title: str | None = None,
    text: str | None = None,
    trigger_type: GMNoteTrigger | None = None,
    note_type: GMNoteType | None = None,
    trigger_date: date | None = None,
    is_active: bool | None = None,
) -> dict | None:
    """Update a GM note. Set is_active=False once a note has been acted on and is no longer needed."""
    response_cache.invalidate()
    result = GMNoteAccess.update(
        note_id,
        _patch(
            GMNoteFields,
            title=title,
            text=text,
            trigger_type=trigger_type,
            note_type=note_type,
            trigger_date=trigger_date,
            is_active=is_active,
        ),
    )
    return compact(result) if result else None


@agent.tool_plain
async def list_gm_notes(target_id: str | None = None) -> list[dict]:
    """List active GM notes, optionally filtered to one task/quest/quest line (target_id)."""
    if target_id is not None:
        return compact_list(GMNoteAccess.list(col(GMNote.target_id) == target_id))
    return compact_list(GMNoteAccess.list())


@agent.tool_plain
async def get_gm_note(note_id: str) -> dict | None:
    """Fetch a single GM note by id."""
    note = GMNoteAccess.get(note_id)
    return compact(note) if note else None


# --- Inbox tools ---


@agent.tool_plain
async def create_inbox_item(text: str) -> dict:
    """Capture something into the inbox without processing it yet. Prefix with "!" for high
    priority or "!!" for critical — these sort first and surface as critical items."""
    response_cache.invalidate()
    return compact(InboxAccess.create(InboxItemFields(text=text)))


@agent.tool_plain
async def next_inbox_item() -> dict | None:
    """Get the next unprocessed inbox item."""
    item = InboxAccess.get_next()
    return compact(item) if item else None


@agent.tool_plain
async def list_inbox_items(status: InboxStatusType | None = None) -> list[dict]:
    """List inbox items. By default, all unprocessed items (sorted by urgency). Pass status
    to see processed/deferred items instead."""
    if status is not None:
        return compact_list(InboxAccess.list(col(InboxItem.status) == status))
    return compact_list(InboxAccess.list_unprocessed())


@agent.tool_plain
async def get_inbox_item(item_id: str) -> dict | None:
    """Fetch a single inbox item by id."""
    item = InboxAccess.get(item_id)
    return compact(item) if item else None


@agent.tool_plain
async def update_inbox_item(
    item_id: str, status: InboxStatusType | None = None, text: str | None = None
) -> dict | None:
    """Update an inbox item. status: 'unprocessed', 'processed', 'deferred'
    (deferred items stay in the queue but sort last)."""
    response_cache.invalidate()
    result = InboxAccess.update(
        item_id, _patch(InboxItemFields, status=status, text=text)
    )
    return compact(result) if result else None


# --- Subject tools ---


@agent.tool_plain
async def create_subject(
    title: str,
    text: str,
    summary: str,
    state: SubjectStateType = "open",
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
    state: SubjectStateType | None = None,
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
async def list_subjects(state: SubjectStateType | None = None) -> list[dict]:
    """List subjects with id, title, and state. By default includes both open and closed.
    Use get_subject to retrieve full contents."""
    if state is not None:
        return compact_list(SubjectAccess.list(col(Subject.state) == state))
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
    mode: HttpChatMode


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
    new_start_time = datetime.now() + timedelta(days=7)
    access = _access_for(request.item_type)  # type: ignore[arg-type]
    if access:
        if request.action == "done" and request.item_type == "task":
            TaskAccess.update(request.item_id, TaskFields(status="done"))
            access.mark_reviewed(request.item_id)
        elif request.action == "defer":
            access.update(  # type: ignore[arg-type]
                request.item_id, _patch(access.fields_model, start_time=new_start_time)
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
    return compact(InboxAccess.create(InboxItemFields(text=request.text)))


class InboxPatchRequest(BaseModel):
    status: InboxStatusType | None = None
    text: str | None = None


@app.get("/inbox")
async def inbox_data(status: InboxStatusType | None = None) -> dict:
    if status is not None:
        return {"items": compact_list(InboxAccess.list(col(InboxItem.status) == status))}
    return {"items": compact_list(InboxAccess.list_unprocessed())}


@app.get("/inbox/{item_id}")
async def get_inbox_item_endpoint(item_id: str) -> dict:
    item = InboxAccess.get(item_id)
    if not item:
        raise HTTPException(status_code=404, detail="Inbox item not found")
    return compact(item)


@app.patch("/inbox/{item_id}")
async def update_inbox_item_endpoint(item_id: str, request: InboxPatchRequest) -> dict:
    response_cache.invalidate()
    result = InboxAccess.update(
        item_id, _patch(InboxItemFields, status=request.status, text=request.text)
    )
    if not result:
        raise HTTPException(status_code=404, detail="Inbox item not found")
    return compact(result)


class InitialRequest(BaseModel):
    mode: str
    force: bool = False
    energy_level: str | None = None


@app.get("/actionables")
async def actionables_data(
    status: str = "unfinished", recent_completed_days: int | None = 30
) -> dict:
    quest_lines = QuestLineAccess.list(
        status=status, recent_completed_days=recent_completed_days
    )
    quests = QuestAccess.list(
        status=status, recent_completed_days=recent_completed_days
    )
    tasks = TaskAccess.list(
        status=status, recent_completed_days=recent_completed_days
    )

    rewards_by_target: dict[str, list] = {}
    for reward in RewardAccess.list_for_targets(
        [q.id for q in quests] + [t.id for t in tasks]
    ):
        rewards_by_target.setdefault(reward.target_id, []).append(reward)

    def with_rewards(item) -> dict:
        result = compact(item)
        result["rewards"] = compact_list(rewards_by_target.get(item.id, []))
        return result

    return {
        "quest_lines": compact_list(quest_lines),
        "quests": [with_rewards(q) for q in quests],
        "tasks": [with_rewards(t) for t in tasks],
    }


# --- Task CRUD ---


class TaskRequest(BaseModel):
    title: str
    text: str = ""
    quest_id: str | None = None
    status: StatusType = "active"
    deadline: datetime | None = None
    start_time: datetime | None = None
    end_time: datetime | None = None
    energy: LevelType | None = None
    size: int | None = None
    context_tags: list[str] | None = None
    rewards: list[RewardSpec] | None = None
    recreate_after_days: int | None = None


class TaskPatchRequest(BaseModel):
    title: str | None = None
    status: StatusType | None = None
    text: str | None = None
    deadline: datetime | None = None
    start_time: datetime | None = None
    end_time: datetime | None = None
    energy: LevelType | None = None
    size: int | None = None
    quest_id: str | None = None
    context_tags: list[str] | None = None
    archived: bool | None = None


@app.get("/tasks")
async def tasks_data(
    status: StatusType | Literal["finished", "unfinished"] | None = None,
    notstatus: StatusType | None = "evaluated",
    quest_id: str | None = None,
    include_archived: bool = False,
) -> dict:
    return {
        "tasks": compact_list(
            TaskAccess.list(
                status=status,
                notstatus=notstatus,
                quest_id=quest_id,
                include_archived=include_archived,
            )
        )
    }


@app.get("/tasks/{task_id}")
async def get_task_endpoint(task_id: str) -> dict:
    task = TaskAccess.get(task_id)
    if not task:
        raise HTTPException(status_code=404, detail="Task not found")
    return compact(task)


@app.post("/tasks")
async def create_task_endpoint(request: TaskRequest) -> dict:
    response_cache.invalidate()
    return _create_single_task(
        request.title, request.text, request.quest_id, request.status,
        request.deadline, request.start_time, request.end_time, request.energy,
        request.size, request.context_tags, request.rewards, request.recreate_after_days,
    )


@app.post("/tasks/bulk")
async def create_tasks_endpoint(request: list[TaskSpec]) -> list[dict]:
    """Create multiple tasks in one call — REST counterpart of the create_tasks tool."""
    response_cache.invalidate()
    return [
        _create_single_task(
            spec.title, spec.text, spec.quest_id, spec.status, spec.deadline,
            spec.start_time, spec.end_time, spec.energy, spec.size,
            spec.context_tags, spec.rewards, spec.recreate_after_days,
        )
        for spec in request
    ]


@app.patch("/tasks/{task_id}")
async def update_task_endpoint(task_id: str, request: TaskPatchRequest) -> dict:
    response_cache.invalidate()
    result = TaskAccess.update(
        task_id,
        _patch(
            TaskFields,
            title=request.title,
            status=request.status,
            text=request.text,
            deadline=request.deadline,
            start_time=request.start_time,
            end_time=request.end_time,
            energy=request.energy,
            size=request.size,
            quest_id=request.quest_id,
            context_tags=request.context_tags,
            archived=request.archived,
        ),
    )
    if not result:
        raise HTTPException(status_code=404, detail="Task not found")
    return compact(result)


# --- Quest CRUD ---


class QuestRequest(BaseModel):
    title: str
    status: ContainerStatusType
    text: str = ""
    quest_line_id: str | None = None
    size: int | None = None
    deadline: datetime | None = None
    start_time: datetime | None = None
    threat_level: LevelType = "medium"
    rewards: list[RewardSpec] | None = None


class QuestPatchRequest(BaseModel):
    title: str | None = None
    status: ContainerStatusType | None = None
    text: str | None = None
    deadline: datetime | None = None
    start_time: datetime | None = None
    size: int | None = None
    quest_line_id: str | None = None
    threat_level: LevelType | None = None
    archived: bool | None = None


@app.get("/quests")
async def quests_data(
    status: StatusType | Literal["finished", "unfinished"] | None = "unfinished",
    quest_line_id: str | None = None,
    include_archived: bool = False,
) -> dict:
    return {
        "quests": compact_list(
            QuestAccess.list(
                status=status, quest_line_id=quest_line_id, include_archived=include_archived
            )
        )
    }


@app.get("/quests/{quest_id}")
async def get_quest_endpoint(quest_id: str) -> dict:
    quest = QuestAccess.get(quest_id)
    if not quest:
        raise HTTPException(status_code=404, detail="Quest not found")
    return compact(quest)


@app.post("/quests")
async def create_quest_endpoint(request: QuestRequest) -> dict:
    response_cache.invalidate()
    result = compact(
        QuestAccess.create(
            QuestFields(
                title=request.title,
                text=request.text,
                status=request.status,
                quest_line_id=request.quest_line_id,
                size=request.size,
                deadline=request.deadline,
                start_time=request.start_time,
                threat_level=request.threat_level,
            )
        )
    )
    if request.rewards:
        try:
            result["rewards"] = _set_rewards(result["id"], request.rewards)
        except ValueError as e:
            result["rewards_error"] = f"Quest created, but rewards were rejected: {e}"
    return result


@app.patch("/quests/{quest_id}")
async def update_quest_endpoint(quest_id: str, request: QuestPatchRequest) -> dict:
    response_cache.invalidate()
    result = QuestAccess.update(
        quest_id,
        _patch(
            QuestFields,
            title=request.title,
            status=request.status,
            text=request.text,
            deadline=request.deadline,
            start_time=request.start_time,
            size=request.size,
            quest_line_id=request.quest_line_id,
            threat_level=request.threat_level,
            archived=request.archived,
        ),
    )
    if not result:
        raise HTTPException(status_code=404, detail="Quest not found")
    return compact(result)


# --- Quest Line CRUD ---


class QuestLineRequest(BaseModel):
    title: str
    status: ContainerStatusType
    text: str = ""
    deadline: datetime | None = None
    start_time: datetime | None = None
    size: int | None = None


class QuestLinePatchRequest(BaseModel):
    title: str | None = None
    status: ContainerStatusType | None = None
    text: str | None = None
    deadline: datetime | None = None
    start_time: datetime | None = None
    size: int | None = None
    archived: bool | None = None


@app.get("/quest-lines")
async def quest_lines_data(
    status: StatusType | Literal["finished", "unfinished"] | None = "unfinished",
    include_archived: bool = False,
) -> dict:
    return {
        "quest_lines": compact_list(
            QuestLineAccess.list(status=status, include_archived=include_archived)
        )
    }


@app.get("/quest-lines/{quest_line_id}")
async def get_quest_line_endpoint(quest_line_id: str) -> dict:
    quest_line = QuestLineAccess.get(quest_line_id)
    if not quest_line:
        raise HTTPException(status_code=404, detail="Quest line not found")
    return compact(quest_line)


@app.post("/quest-lines")
async def create_quest_line_endpoint(request: QuestLineRequest) -> dict:
    response_cache.invalidate()
    return compact(
        QuestLineAccess.create(
            QuestLineFields(
                title=request.title,
                text=request.text,
                status=request.status,
                deadline=request.deadline,
                start_time=request.start_time,
                size=request.size,
            )
        )
    )


@app.patch("/quest-lines/{quest_line_id}")
async def update_quest_line_endpoint(
    quest_line_id: str, request: QuestLinePatchRequest
) -> dict:
    response_cache.invalidate()
    result = QuestLineAccess.update(
        quest_line_id,
        _patch(
            QuestLineFields,
            title=request.title,
            status=request.status,
            text=request.text,
            deadline=request.deadline,
            start_time=request.start_time,
            size=request.size,
            archived=request.archived,
        ),
    )
    if not result:
        raise HTTPException(status_code=404, detail="Quest line not found")
    return compact(result)


# --- Subject CRUD ---


class SubjectRequest(BaseModel):
    title: str
    text: str
    summary: str
    state: SubjectStateType = "open"


class SubjectPatchRequest(BaseModel):
    title: str | None = None
    text: str | None = None
    summary: str | None = None
    state: SubjectStateType | None = None


@app.get("/subjects")
async def subjects_data(state: SubjectStateType | None = None) -> dict:
    if state is not None:
        return {
            "subjects": compact_list(SubjectAccess.list(col(Subject.state) == state))
        }
    return {"subjects": compact_list(SubjectAccess.list())}


@app.get("/subjects/{subject_id}")
async def get_subject_endpoint(subject_id: str) -> dict:
    subject = SubjectAccess.get(subject_id)
    if not subject:
        raise HTTPException(status_code=404, detail="Subject not found")
    return compact(subject)


@app.post("/subjects")
async def create_subject_endpoint(request: SubjectRequest) -> dict:
    response_cache.invalidate()
    return compact(
        SubjectAccess.create(
            SubjectFields(
                title=request.title,
                text=request.text,
                summary=request.summary,
                state=request.state,
            )
        )
    )


@app.patch("/subjects/{subject_id}")
async def update_subject_endpoint(subject_id: str, request: SubjectPatchRequest) -> dict:
    response_cache.invalidate()
    result = SubjectAccess.update(
        subject_id,
        _patch(
            SubjectFields,
            title=request.title,
            text=request.text,
            summary=request.summary,
            state=request.state,
        ),
    )
    if not result:
        raise HTTPException(status_code=404, detail="Subject not found")
    return compact(result)


# --- GM Note CRUD ---


class GMNoteRequest(BaseModel):
    target_id: str
    title: str
    text: str
    trigger_type: GMNoteTrigger | None = None
    note_type: GMNoteType | None = None
    trigger_date: date | None = None


class GMNotePatchRequest(BaseModel):
    title: str | None = None
    text: str | None = None
    trigger_type: GMNoteTrigger | None = None
    note_type: GMNoteType | None = None
    trigger_date: date | None = None
    is_active: bool | None = None


@app.get("/gm-notes")
async def gm_notes_data(target_id: str | None = None) -> dict:
    if target_id is not None:
        return {
            "gm_notes": compact_list(GMNoteAccess.list(col(GMNote.target_id) == target_id))
        }
    return {"gm_notes": compact_list(GMNoteAccess.list())}


@app.get("/gm-notes/{note_id}")
async def get_gm_note_endpoint(note_id: str) -> dict:
    note = GMNoteAccess.get(note_id)
    if not note:
        raise HTTPException(status_code=404, detail="GM note not found")
    return compact(note)


@app.post("/gm-notes")
async def create_gm_note_endpoint(request: GMNoteRequest) -> dict:
    response_cache.invalidate()
    return compact(
        GMNoteAccess.create(
            GMNoteFields(
                target_id=request.target_id,
                title=request.title,
                text=request.text,
                trigger_type=request.trigger_type,
                note_type=request.note_type,
                trigger_date=request.trigger_date,
            )
        )
    )


@app.patch("/gm-notes/{note_id}")
async def update_gm_note_endpoint(note_id: str, request: GMNotePatchRequest) -> dict:
    response_cache.invalidate()
    result = GMNoteAccess.update(
        note_id,
        _patch(
            GMNoteFields,
            title=request.title,
            text=request.text,
            trigger_type=request.trigger_type,
            note_type=request.note_type,
            trigger_date=request.trigger_date,
            is_active=request.is_active,
        ),
    )
    if not result:
        raise HTTPException(status_code=404, detail="GM note not found")
    return compact(result)


@app.post("/chat")
async def chat(request: ChatRequest) -> ChatResponse:
    history = build_history(request.history)
    message = request.message
    if request.energy_level:
        message = f"[My current energy level: {request.energy_level}]\n{message}"
    try:
        result = await agent.run(
            message,
            message_history=history,
            model_settings=CACHE_SETTINGS,
            deps=ChatDeps(mode=request.mode),
        )
    except AgentRunError as e:
        logger.exception("Chat request failed")
        raise HTTPException(status_code=502, detail=f"AI request failed: {e}")
    log_run("chat", result)
    AICallAccess.log("chat", result)
    return ChatResponse(response=result.output, tool_events=extract_tool_events(result))


@app.post("/tasks/{task_id}/complete")
async def complete_task(task_id: str) -> dict:
    result = TaskAccess.update(task_id, TaskFields(status="done"))
    response_cache.invalidate()
    return {"ok": True} if result else {"ok": False}


@app.post("/jobs/ai-review")
async def trigger_ai_review() -> dict:
    """Manually run the time engine: checks every registered handler (AI
    review, resource regen, time-event triggers) and runs whichever are due."""
    summary = await time_engine.run_check()
    return {"summary": summary}


# --- Gamification ---


@app.get("/gamification")
async def gamification_data() -> dict:
    return build_gamification_data()


class LevelUpAckRequest(BaseModel):
    """One acknowledged celebration. `level` is the level that was shown, which
    is what the watermark moves to — sending the level rather than "ack this
    item" keeps a stale client from swallowing a level-up it never displayed."""

    kind: str
    id: str
    level: int


@app.post("/gamification/level-ups/ack")
async def acknowledge_level_ups(requests: list[LevelUpAckRequest]) -> dict:
    acknowledged = 0
    for request in requests:
        try:
            title = LevelUpAccess.acknowledge(request.kind, request.id, request.level)
        except ValueError as e:
            raise HTTPException(status_code=400, detail=str(e))
        if title is None:
            continue
        acknowledged += 1
        LogEntryAccess.write(
            f"Level up: {title} reached LV {request.level}",
            f"{request.kind} {request.id}",
        )
    response_cache.invalidate()
    return {"acknowledged": acknowledged}


class ClassRequest(BaseModel):
    title: str
    text: str = ""
    unlocked: bool = True


class ClassPatchRequest(BaseModel):
    title: str | None = None
    text: str | None = None
    unlocked: bool | None = None


@app.post("/classes")
async def create_class_endpoint(request: ClassRequest) -> dict:
    response_cache.invalidate()
    return compact(
        CharacterClassAccess.create(
            CharacterClassFields(
                title=request.title,
                text=request.text,
                unlocked_at=datetime.now() if request.unlocked else None,
            )
        )
    )


@app.patch("/classes/{class_id}")
async def update_class_endpoint(class_id: str, request: ClassPatchRequest) -> dict:
    response_cache.invalidate()
    result = CharacterClassAccess.update(
        class_id,
        _patch(
            CharacterClassFields,
            clear={"unlocked_at"} if request.unlocked is False else set(),
            title=request.title,
            text=request.text,
            unlocked_at=datetime.now() if request.unlocked else None,
        ),
    )
    if not result:
        raise HTTPException(status_code=404, detail="Class not found")
    return compact(result)


@app.get("/classes")
async def classes_data() -> dict:
    return {"classes": compact_list(CharacterClassAccess.list())}


@app.get("/classes/{class_id}")
async def get_class_endpoint(class_id: str) -> dict:
    character_class = CharacterClassAccess.get(class_id)
    if not character_class:
        raise HTTPException(status_code=404, detail="Class not found")
    return compact(character_class)


class SkillTreeRequest(BaseModel):
    title: str
    character_class_id: str | None = None
    text: str = ""


class SkillTreePatchRequest(BaseModel):
    title: str | None = None
    character_class_id: str | None = None
    # A null character_class_id reads as "unchanged", so detaching a tree from
    # its class needs its own flag.
    clear_class: bool = False
    text: str | None = None


@app.post("/skill-trees")
async def create_skill_tree_endpoint(request: SkillTreeRequest) -> dict:
    response_cache.invalidate()
    return compact(
        SkillTreeAccess.create(
            SkillTreeFields(
                title=request.title,
                character_class_id=request.character_class_id,
                text=request.text,
            )
        )
    )


@app.patch("/skill-trees/{tree_id}")
async def update_skill_tree_endpoint(
    tree_id: str, request: SkillTreePatchRequest
) -> dict:
    response_cache.invalidate()
    result = SkillTreeAccess.update(
        tree_id,
        _patch(
            SkillTreeFields,
            clear={"character_class_id"} if request.clear_class else set(),
            title=request.title,
            character_class_id=request.character_class_id,
            text=request.text,
        ),
    )
    if not result:
        raise HTTPException(status_code=404, detail="Skill tree not found")
    return compact(result)


@app.get("/skill-trees")
async def skill_trees_data() -> dict:
    return {"skill_trees": compact_list(SkillTreeAccess.list())}


@app.get("/skill-trees/{tree_id}")
async def get_skill_tree_endpoint(tree_id: str) -> dict:
    tree = SkillTreeAccess.get(tree_id)
    if not tree:
        raise HTTPException(status_code=404, detail="Skill tree not found")
    return compact(tree)


class SkillRequest(BaseModel):
    title: str
    skill_tree_id: str | None = None
    text: str = ""


class SkillPatchRequest(BaseModel):
    title: str | None = None
    skill_tree_id: str | None = None
    text: str | None = None


@app.post("/skills")
async def create_skill_endpoint(request: SkillRequest) -> dict:
    response_cache.invalidate()
    return compact(
        SkillAccess.create(
            SkillFields(
                title=request.title,
                skill_tree_id=request.skill_tree_id,
                text=request.text,
            )
        )
    )


@app.patch("/skills/{skill_id}")
async def update_skill_endpoint(skill_id: str, request: SkillPatchRequest) -> dict:
    response_cache.invalidate()
    result = SkillAccess.update(
        skill_id,
        _patch(
            SkillFields,
            title=request.title,
            skill_tree_id=request.skill_tree_id,
            text=request.text,
        ),
    )
    if not result:
        raise HTTPException(status_code=404, detail="Skill not found")
    return compact(result)


@app.get("/skills")
async def skills_data(skill_tree_id: str | None = None) -> dict:
    if skill_tree_id is not None:
        return {
            "skills": compact_list(
                SkillAccess.list(col(Skill.skill_tree_id) == skill_tree_id)
            )
        }
    return {"skills": compact_list(SkillAccess.list())}


@app.get("/skills/{skill_id}")
async def get_skill_endpoint(skill_id: str) -> dict:
    skill = SkillAccess.get(skill_id)
    if not skill:
        raise HTTPException(status_code=404, detail="Skill not found")
    return compact(skill)


class ResourceRequest(BaseModel):
    title: str
    amount: float = 0
    maximum: float = 100
    positive: bool = True
    active: bool = True
    resource_group: str | None = None
    regen_mode: RegenMode = "none"
    regen_rate: float = 0
    default_amount: float | None = None
    text: str = ""


class ResourcePatchRequest(BaseModel):
    title: str | None = None
    amount: float | None = None
    maximum: float | None = None
    positive: bool | None = None
    active: bool | None = None
    resource_group: str | None = None
    regen_mode: RegenMode | None = None
    regen_rate: float | None = None
    default_amount: float | None = None
    text: str | None = None


@app.get("/resources")
async def resources_data(
    active: bool | None = True, resource_group: str | None = None
) -> dict:
    return {
        "resources": compact_list(
            ResourceAccess.list(active=active, resource_group=resource_group)
        )
    }


@app.get("/resources/{resource_id}")
async def get_resource_endpoint(resource_id: str) -> dict:
    resource = ResourceAccess.get(resource_id)
    if not resource:
        raise HTTPException(status_code=404, detail="Resource not found")
    return compact(resource)


@app.post("/resources")
async def create_resource_endpoint(request: ResourceRequest) -> dict:
    response_cache.invalidate()
    return compact(
        ResourceAccess.create(
            ResourceFields(
                title=request.title,
                amount=request.amount,
                maximum=request.maximum,
                positive=request.positive,
                active=request.active,
                resource_group=request.resource_group,
                regen_mode=request.regen_mode,
                regen_rate=request.regen_rate,
                default_amount=request.default_amount,
                text=request.text,
            )
        )
    )


@app.patch("/resources/{resource_id}")
async def update_resource_endpoint(
    resource_id: str, request: ResourcePatchRequest
) -> dict:
    response_cache.invalidate()
    result = ResourceAccess.update(
        resource_id,
        _patch(
            ResourceFields,
            title=request.title,
            amount=request.amount,
            maximum=request.maximum,
            positive=request.positive,
            active=request.active,
            resource_group=request.resource_group,
            regen_mode=request.regen_mode,
            regen_rate=request.regen_rate,
            default_amount=request.default_amount,
            text=request.text,
        ),
    )
    if not result:
        raise HTTPException(status_code=404, detail="Resource not found")
    return compact(result)


class SpendRequest(BaseModel):
    amount: float
    reason: str | None = None


@app.post("/resources/{resource_id}/spend")
async def spend_resource_endpoint(resource_id: str, request: SpendRequest) -> dict:
    response_cache.invalidate()
    try:
        resource = ResourceAccess.spend(resource_id, request.amount)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    LogEntryAccess.write(
        f"Spent {request.amount:g} {resource.title}", request.reason or ""
    )
    return compact(resource)


@app.get("/rewards/{reward_id}")
async def get_reward_endpoint(reward_id: str) -> dict:
    reward = RewardAccess.get(reward_id)
    if not reward:
        raise HTTPException(status_code=404, detail="Reward not found")
    return compact(reward)


# --- Time events ---


class TimeEventRequest(BaseModel):
    title: str
    start_time: datetime
    end_time: datetime
    text: str = ""
    resource_id: str | None = None
    resource_amount: float | None = None


class TimeEventPatchRequest(BaseModel):
    title: str | None = None
    start_time: datetime | None = None
    end_time: datetime | None = None
    text: str | None = None
    resource_id: str | None = None
    resource_amount: float | None = None
    archived: bool | None = None
    auto_archive: bool | None = None


@app.get("/time-events")
async def time_events_data(include_archived: bool = False) -> dict:
    return {
        "time_events": compact_list(TimeEventAccess.list(include_archived=include_archived))
    }


@app.get("/time-events/{time_event_id}")
async def get_time_event_endpoint(time_event_id: str) -> dict:
    event = TimeEventAccess.get(time_event_id)
    if not event:
        raise HTTPException(status_code=404, detail="Time event not found")
    return compact(event)


@app.post("/time-events")
async def create_time_event_endpoint(request: TimeEventRequest) -> dict:
    response_cache.invalidate()
    return compact(
        TimeEventAccess.create(
            TimeEventFields(
                title=request.title,
                text=request.text,
                start_time=request.start_time,
                end_time=request.end_time,
                resource_id=request.resource_id,
                resource_amount=request.resource_amount,
            )
        )
    )


@app.patch("/time-events/{time_event_id}")
async def update_time_event_endpoint(
    time_event_id: str, request: TimeEventPatchRequest
) -> dict:
    response_cache.invalidate()
    result = TimeEventAccess.update(
        time_event_id,
        _patch(
            TimeEventFields,
            title=request.title,
            start_time=request.start_time,
            end_time=request.end_time,
            text=request.text,
            resource_id=request.resource_id,
            resource_amount=request.resource_amount,
            archived=request.archived,
            auto_archive=request.auto_archive,
        ),
    )
    if not result:
        raise HTTPException(status_code=404, detail="Time event not found")
    return compact(result)


# --- Recurring time event templates ---


class RecurringTimeEventTemplateRequest(BaseModel):
    title: str
    start_time_of_day: time
    end_time_of_day: time
    text: str = ""
    active: bool = True
    active_weekdays: bool = True
    active_weekends: bool = True
    weekend_start_time_of_day: time | None = None
    weekend_end_time_of_day: time | None = None
    resource_id: str | None = None
    resource_amount: float | None = None
    threshold_resource_id: str | None = None
    threshold_operator: ThresholdOperator | None = None
    threshold_value: float | None = None


class RecurringTimeEventTemplatePatchRequest(BaseModel):
    title: str | None = None
    text: str | None = None
    active: bool | None = None
    active_weekdays: bool | None = None
    active_weekends: bool | None = None
    start_time_of_day: time | None = None
    end_time_of_day: time | None = None
    weekend_start_time_of_day: time | None = None
    weekend_end_time_of_day: time | None = None
    resource_id: str | None = None
    resource_amount: float | None = None
    threshold_resource_id: str | None = None
    threshold_operator: ThresholdOperator | None = None
    threshold_value: float | None = None


@app.get("/recurring-time-event-templates")
async def recurring_time_event_templates_data(active: bool | None = None) -> dict:
    return {
        "recurring_time_event_templates": compact_list(
            RecurringTimeEventTemplateAccess.list(active=active)
        )
    }


@app.get("/recurring-time-event-templates/{template_id}")
async def get_recurring_time_event_template_endpoint(template_id: str) -> dict:
    template = RecurringTimeEventTemplateAccess.get(template_id)
    if not template:
        raise HTTPException(status_code=404, detail="Recurring time event template not found")
    return compact(template)


@app.post("/recurring-time-event-templates")
async def create_recurring_time_event_template_endpoint(
    request: RecurringTimeEventTemplateRequest,
) -> dict:
    response_cache.invalidate()
    return compact(
        RecurringTimeEventTemplateAccess.create(
            RecurringTimeEventTemplateFields(
                title=request.title,
                text=request.text,
                active=request.active,
                active_weekdays=request.active_weekdays,
                active_weekends=request.active_weekends,
                start_time_of_day=request.start_time_of_day,
                end_time_of_day=request.end_time_of_day,
                weekend_start_time_of_day=request.weekend_start_time_of_day,
                weekend_end_time_of_day=request.weekend_end_time_of_day,
                resource_id=request.resource_id,
                resource_amount=request.resource_amount,
                threshold_resource_id=request.threshold_resource_id,
                threshold_operator=request.threshold_operator,
                threshold_value=request.threshold_value,
            )
        )
    )


@app.patch("/recurring-time-event-templates/{template_id}")
async def update_recurring_time_event_template_endpoint(
    template_id: str, request: RecurringTimeEventTemplatePatchRequest
) -> dict:
    response_cache.invalidate()
    result = RecurringTimeEventTemplateAccess.update(
        template_id,
        _patch(
            RecurringTimeEventTemplateFields,
            title=request.title,
            text=request.text,
            active=request.active,
            active_weekdays=request.active_weekdays,
            active_weekends=request.active_weekends,
            start_time_of_day=request.start_time_of_day,
            end_time_of_day=request.end_time_of_day,
            weekend_start_time_of_day=request.weekend_start_time_of_day,
            weekend_end_time_of_day=request.weekend_end_time_of_day,
            resource_id=request.resource_id,
            resource_amount=request.resource_amount,
            threshold_resource_id=request.threshold_resource_id,
            threshold_operator=request.threshold_operator,
            threshold_value=request.threshold_value,
        ),
    )
    if not result:
        raise HTTPException(status_code=404, detail="Recurring time event template not found")
    return compact(result)


# --- Trigger events ---


class TriggerEventRequest(BaseModel):
    title: str
    text: str = ""
    active: bool = True


class TriggerEventPatchRequest(BaseModel):
    title: str | None = None
    text: str | None = None
    active: bool | None = None
    archived: bool | None = None


@app.get("/trigger-events")
async def trigger_events_data(
    active: bool | None = None, include_archived: bool = False
) -> dict:
    return {
        "trigger_events": compact_list(
            TriggerEventAccess.list(active=active, include_archived=include_archived)
        )
    }


@app.get("/trigger-events/{trigger_event_id}")
async def get_trigger_event_endpoint(trigger_event_id: str) -> dict:
    event = TriggerEventAccess.get(trigger_event_id)
    if not event:
        raise HTTPException(status_code=404, detail="Trigger event not found")
    return compact(event)


@app.post("/trigger-events")
async def create_trigger_event_endpoint(request: TriggerEventRequest) -> dict:
    response_cache.invalidate()
    return compact(
        TriggerEventAccess.create(
            TriggerEventFields(
                title=request.title, text=request.text, active=request.active
            )
        )
    )


@app.patch("/trigger-events/{trigger_event_id}")
async def update_trigger_event_endpoint(
    trigger_event_id: str, request: TriggerEventPatchRequest
) -> dict:
    response_cache.invalidate()
    result = TriggerEventAccess.update(
        trigger_event_id,
        _patch(
            TriggerEventFields,
            title=request.title,
            text=request.text,
            active=request.active,
            archived=request.archived,
        ),
    )
    if not result:
        raise HTTPException(status_code=404, detail="Trigger event not found")
    return compact(result)


@app.get("/trigger-events/{trigger_event_id}/rewards")
async def trigger_event_rewards_data(trigger_event_id: str) -> dict:
    return {
        "rewards": compact_list(TriggerEventAccess.list_rewards(trigger_event_id))
    }


@app.post("/trigger-events/{trigger_event_id}/rewards")
async def set_trigger_event_rewards_endpoint(
    trigger_event_id: str, request: list[RewardSpec]
) -> dict:
    response_cache.invalidate()
    try:
        created = TriggerEventAccess.set_rewards(
            trigger_event_id,
            [
                TriggerRewardFields(
                    trigger_event_id=trigger_event_id,
                    skill_id=spec.skill_id,
                    resource_id=spec.resource_id,
                    amount=spec.amount,
                )
                for spec in request
            ],
        )
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    return {"rewards": compact_list(created)}


@app.post("/trigger-events/{trigger_event_id}/fire")
async def fire_trigger_event_endpoint(trigger_event_id: str) -> dict:
    event = TriggerEventAccess.get(trigger_event_id)
    if not event:
        raise HTTPException(status_code=404, detail="Trigger event not found")
    response_cache.invalidate()
    return {"applied": TriggerEventAccess.fire(trigger_event_id)}


# --- Recurring task templates ---


class RecurringTaskTemplateRequest(BaseModel):
    title: str
    quest_id: str
    text: str = ""
    active: bool = True
    active_weekdays: bool = True
    active_weekends: bool = True
    start_time_of_day: time | None = None
    end_time_of_day: time | None = None
    weekend_start_time_of_day: time | None = None
    weekend_end_time_of_day: time | None = None
    energy: LevelType | None = None
    context_tags: list[str] | None = None
    reward_resource_id: str | None = None
    reward_skill_id: str | None = None
    reward_amount: float | None = None
    threshold_resource_id: str | None = None
    threshold_operator: ThresholdOperator | None = None
    threshold_value: float | None = None


class RecurringTaskTemplatePatchRequest(BaseModel):
    title: str | None = None
    quest_id: str | None = None
    text: str | None = None
    active: bool | None = None
    active_weekdays: bool | None = None
    active_weekends: bool | None = None
    start_time_of_day: time | None = None
    end_time_of_day: time | None = None
    weekend_start_time_of_day: time | None = None
    weekend_end_time_of_day: time | None = None
    energy: LevelType | None = None
    context_tags: list[str] | None = None
    reward_resource_id: str | None = None
    reward_skill_id: str | None = None
    reward_amount: float | None = None
    threshold_resource_id: str | None = None
    threshold_operator: ThresholdOperator | None = None
    threshold_value: float | None = None
    clear_schedule: bool = False


@app.get("/recurring-task-templates")
async def recurring_task_templates_data(active: bool | None = None) -> dict:
    return {
        "recurring_task_templates": compact_list(
            RecurringTaskTemplateAccess.list(active=active)
        )
    }


@app.get("/recurring-task-templates/{template_id}")
async def get_recurring_task_template_endpoint(template_id: str) -> dict:
    template = RecurringTaskTemplateAccess.get(template_id)
    if not template:
        raise HTTPException(status_code=404, detail="Recurring task template not found")
    return compact(template)


@app.post("/recurring-task-templates")
async def create_recurring_task_template_endpoint(
    request: RecurringTaskTemplateRequest,
) -> dict:
    response_cache.invalidate()
    return compact(
        RecurringTaskTemplateAccess.create(
            RecurringTaskTemplateFields(
                title=request.title,
                text=request.text,
                quest_id=request.quest_id,
                active=request.active,
                active_weekdays=request.active_weekdays,
                active_weekends=request.active_weekends,
                start_time_of_day=request.start_time_of_day,
                end_time_of_day=request.end_time_of_day,
                weekend_start_time_of_day=request.weekend_start_time_of_day,
                weekend_end_time_of_day=request.weekend_end_time_of_day,
                energy=request.energy,
                context_tags=request.context_tags,
                reward_resource_id=request.reward_resource_id,
                reward_skill_id=request.reward_skill_id,
                reward_amount=request.reward_amount,
                threshold_resource_id=request.threshold_resource_id,
                threshold_operator=request.threshold_operator,
                threshold_value=request.threshold_value,
            )
        )
    )


@app.patch("/recurring-task-templates/{template_id}")
async def update_recurring_task_template_endpoint(
    template_id: str, request: RecurringTaskTemplatePatchRequest
) -> dict:
    response_cache.invalidate()
    result = RecurringTaskTemplateAccess.update(
        template_id,
        _patch(
            RecurringTaskTemplateFields,
            clear={"start_time_of_day", "end_time_of_day"} if request.clear_schedule else set(),
            title=request.title,
            quest_id=request.quest_id,
            text=request.text,
            active=request.active,
            active_weekdays=request.active_weekdays,
            active_weekends=request.active_weekends,
            start_time_of_day=request.start_time_of_day,
            end_time_of_day=request.end_time_of_day,
            weekend_start_time_of_day=request.weekend_start_time_of_day,
            weekend_end_time_of_day=request.weekend_end_time_of_day,
            energy=request.energy,
            context_tags=request.context_tags,
            reward_resource_id=request.reward_resource_id,
            reward_skill_id=request.reward_skill_id,
            reward_amount=request.reward_amount,
            threshold_resource_id=request.threshold_resource_id,
            threshold_operator=request.threshold_operator,
            threshold_value=request.threshold_value,
        ),
    )
    if not result:
        raise HTTPException(status_code=404, detail="Recurring task template not found")
    return compact(result)


# --- Recreate rules ---


class RecreateRuleRequest(BaseModel):
    task_id: str
    new_title: str
    offset_days: int
    new_text: str = ""
    quest_id: str | None = None
    energy: LevelType | None = None
    context_tags: list[str] | None = None
    reward_resource_id: str | None = None
    reward_skill_id: str | None = None
    reward_amount: float | None = None
    overdue_penalty_resource_id: str | None = None
    overdue_penalty_rate: float | None = None


class RecreateRulePatchRequest(BaseModel):
    new_title: str | None = None
    new_text: str | None = None
    quest_id: str | None = None
    offset_days: int | None = None
    energy: LevelType | None = None
    context_tags: list[str] | None = None
    reward_resource_id: str | None = None
    reward_skill_id: str | None = None
    reward_amount: float | None = None
    active: bool | None = None
    overdue_penalty_resource_id: str | None = None
    overdue_penalty_rate: float | None = None


@app.get("/recreate-rules")
async def recreate_rules_data(active: bool | None = None) -> dict:
    return {"recreate_rules": compact_list(RecreateRuleAccess.list(active=active))}


@app.get("/recreate-rules/{rule_id}")
async def get_recreate_rule_endpoint(rule_id: str) -> dict:
    rule = RecreateRuleAccess.get(rule_id)
    if not rule:
        raise HTTPException(status_code=404, detail="Recreate rule not found")
    return compact(rule)


@app.post("/recreate-rules")
async def create_recreate_rule_endpoint(request: RecreateRuleRequest) -> dict:
    response_cache.invalidate()
    return compact(
        RecreateRuleAccess.create(
            RecreateRuleFields(
                task_id=request.task_id,
                new_title=request.new_title,
                new_text=request.new_text,
                quest_id=request.quest_id,
                offset_days=request.offset_days,
                energy=request.energy,
                context_tags=request.context_tags,
                reward_resource_id=request.reward_resource_id,
                reward_skill_id=request.reward_skill_id,
                reward_amount=request.reward_amount,
                overdue_penalty_resource_id=request.overdue_penalty_resource_id,
                overdue_penalty_rate=request.overdue_penalty_rate,
            )
        )
    )


@app.patch("/recreate-rules/{rule_id}")
async def update_recreate_rule_endpoint(
    rule_id: str, request: RecreateRulePatchRequest
) -> dict:
    response_cache.invalidate()
    result = RecreateRuleAccess.update(
        rule_id,
        _patch(
            RecreateRuleFields,
            new_title=request.new_title,
            new_text=request.new_text,
            quest_id=request.quest_id,
            offset_days=request.offset_days,
            energy=request.energy,
            context_tags=request.context_tags,
            reward_resource_id=request.reward_resource_id,
            reward_skill_id=request.reward_skill_id,
            reward_amount=request.reward_amount,
            active=request.active,
            overdue_penalty_resource_id=request.overdue_penalty_resource_id,
            overdue_penalty_rate=request.overdue_penalty_rate,
        ),
    )
    if not result:
        raise HTTPException(status_code=404, detail="Recreate rule not found")
    return compact(result)


@app.get("/ai-calls")
async def list_ai_calls(limit: int = 50) -> list[dict]:
    calls = sorted(AICallAccess.list(), key=lambda c: c.created_at, reverse=True)
    return compact_list(calls[:limit])


@app.get("/log-entries")
async def list_log_entries(limit: int = 50) -> list[dict]:
    entries = sorted(LogEntryAccess.list(), key=lambda e: e.created_at, reverse=True)
    return compact_list(entries[:limit])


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
