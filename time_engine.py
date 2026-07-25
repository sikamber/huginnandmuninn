"""A small registry of deterministic-or-AI "is this due, do it, did it actually
close" handlers, replacing the old single nightly-only entry point.

Each handler owns one concern and follows the same three-phase contract so
none of them have to know about each other. For now this is check-only:
`run_check()` is invoked manually (the frontend's "AI review" button),
trusting the dev not to double-click — no single-flight lock, background
loop, or cron scheduling yet. A future always-on scheduler would need to add
a guard here so overlapping runs of run_check() can't process the same due
condition twice.

Registration order matters: deterministic handlers (archiving, recurring-task
generation, recreate rules, decay) must be registered before
NightlyReviewHandler, so its radar/note scan sees post-cleanup state — e.g.
AutoArchiveHandler running first is why no radar-check code needs to special-
case auto_archive tasks; TaskAccess.list()'s default archived-exclusion
already keeps them out of the AI's view once they're actually archived.
"""

from __future__ import annotations

from typing import Protocol, runtime_checkable

import jobs
from dataaccess import (
    RecreateRuleAccess,
    RecurringTaskTemplateAccess,
    RecurringTimeEventTemplateAccess,
    ResourceAccess,
    TaskAccess,
    TimeEventAccess,
)
from models import TaskFields, TimeEventFields


@runtime_checkable
class TimeHandler(Protocol):
    name: str

    def is_due(self) -> bool:
        """Cheap, no side effects — safe to call anytime."""
        ...

    async def run(self) -> str:
        """Do the work. May call the AI agent. Returns a summary line."""
        ...

    def verify_closed(self) -> str | None:
        """Optional: re-check is_due()-equivalent state after run(). Returns
        None if clean, or a warning string if the due condition is somehow
        still present (e.g. an AI-driven close-out step didn't happen)."""
        ...


_handlers: list[TimeHandler] = []


def register(handler: TimeHandler) -> None:
    _handlers.append(handler)


async def run_check() -> str:
    """Check every registered handler and run the ones that are due."""
    lines: list[str] = []
    for handler in _handlers:
        if not handler.is_due():
            continue
        lines.append(f"[{handler.name}] {await handler.run()}")
        verify = getattr(handler, "verify_closed", None)
        warning = verify() if verify else None
        if warning:
            lines.append(f"[{handler.name}] WARNING: {warning}")
    return "\n\n".join(lines) if lines else "Nothing due."


class AutoArchiveHandler:
    """Archives auto_archive=True tasks and time events once their scheduled
    window has passed, whether done/triggered or not. Self-stamping via the
    archive itself — no unreliable actor involved. Must be registered before
    NightlyReviewHandler (see module docstring)."""

    name = "auto_archive"

    def is_due(self) -> bool:
        return bool(
            TaskAccess.list_due_for_auto_archive()
            or TimeEventAccess.list_due_for_auto_archive()
        )

    async def run(self) -> str:
        due_tasks = TaskAccess.list_due_for_auto_archive()
        for task in due_tasks:
            TaskAccess.update(task.id, TaskFields(archived=True))
        due_events = TimeEventAccess.list_due_for_auto_archive()
        for event in due_events:
            TimeEventAccess.update(event.id, TimeEventFields(archived=True))
        return f"Archived {len(due_tasks)} task(s), {len(due_events)} time event(s)."

    def verify_closed(self) -> str | None:
        return None


class DailyTaskRegenHandler:
    """Deterministically generates today's task from each due recurring
    template — day-type applicability, resource-threshold gate, and
    idempotency (last_generated_date) all resolved without an AI call. Does
    not archive anything itself — relies on AutoArchiveHandler."""

    name = "daily_task_regen"

    def is_due(self) -> bool:
        return bool(RecurringTaskTemplateAccess.list_due())

    async def run(self) -> str:
        due = RecurringTaskTemplateAccess.list_due()
        for template in due:
            RecurringTaskTemplateAccess.generate(template)
        return f"Generated {len(due)} task(s) from templates." if due else "No templates due."

    def verify_closed(self) -> str | None:
        return None


class DailyTimeEventRegenHandler:
    """Deterministically generates today's time event from each due
    recurring template — same day-type/gate/idempotency shape as
    DailyTaskRegenHandler. Does not archive anything itself — relies on
    AutoArchiveHandler."""

    name = "daily_time_event_regen"

    def is_due(self) -> bool:
        return bool(RecurringTimeEventTemplateAccess.list_due())

    async def run(self) -> str:
        due = RecurringTimeEventTemplateAccess.list_due()
        for template in due:
            RecurringTimeEventTemplateAccess.generate(template)
        return (
            f"Generated {len(due)} time event(s) from templates."
            if due
            else "No time event templates due."
        )

    def verify_closed(self) -> str | None:
        return None


class RecreateRuleHandler:
    """Creates the next instance of a recreate-on-completion task once its
    watched task is marked done, and chains a successor rule onto the new
    instance so the cycle continues without AI involvement."""

    name = "recreate_rule"

    def is_due(self) -> bool:
        return bool(RecreateRuleAccess.list_due())

    async def run(self) -> str:
        due = RecreateRuleAccess.list_due()
        for rule in due:
            RecreateRuleAccess.fire(rule)
        return f"Fired {len(due)} recreate rule(s)." if due else "No recreate rules due."

    def verify_closed(self) -> str | None:
        return None


class OverduePenaltyHandler:
    """Applies continuous-time resource decay for recreate-rule tasks
    sitting overdue (e.g. Radar Coverage draining extra while a recurring
    check-in task is overdue) — same elapsed-time approach as
    ResourceRegenHandler."""

    name = "overdue_penalty"

    def is_due(self) -> bool:
        return bool(RecreateRuleAccess.overdue_penalties_due())

    async def run(self) -> str:
        applied = RecreateRuleAccess.apply_overdue_penalties()
        return "; ".join(applied) if applied else "No overdue penalties applied."

    def verify_closed(self) -> str | None:
        return None


class NightlyReviewHandler:
    """Wraps the existing AI-judgment review (jobs.py) unchanged — radar
    checks, GM notes, mark_done follow-ups, user-review-flag housekeeping."""

    name = "nightly_review"

    def __init__(self, agent):
        self._agent = agent

    def is_due(self) -> bool:
        return jobs.nightly_review_is_due()

    async def run(self) -> str:
        return await jobs.run_nightly_review(self._agent)

    def verify_closed(self) -> str | None:
        return jobs.nightly_review_verify_closed()


class ResourceRegenHandler:
    """Resource decay/replenishment, applied continuously against elapsed
    wall-clock time (ResourceAccess.apply_regen) — correct at any check
    frequency, not just once a day."""

    name = "resource_regen"

    def is_due(self) -> bool:
        return ResourceAccess.regen_due()

    async def run(self) -> str:
        adjustments = ResourceAccess.apply_regen()
        return "; ".join(adjustments) if adjustments else "No resources needed adjustment."

    def verify_closed(self) -> str | None:
        return None  # self-stamping — no unreliable actor involved


class TimeEventTriggerHandler:
    """Applies a TimeEvent's resource delta once its start_time passes.
    Self-stamping (triggered_at) — no unreliable actor involved."""

    name = "time_event_trigger"

    def is_due(self) -> bool:
        return bool(TimeEventAccess.list_due())

    async def run(self) -> str:
        applied = TimeEventAccess.apply_due()
        return "; ".join(applied) if applied else "No time events were due."

    def verify_closed(self) -> str | None:
        return None
