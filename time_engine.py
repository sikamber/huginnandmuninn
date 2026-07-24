"""A small registry of deterministic-or-AI "is this due, do it, did it actually
close" handlers, replacing the old single nightly-only entry point.

Each handler owns one concern (AI review, resource regen, TimeEvent triggers)
and follows the same three-phase contract so none of them have to know about
each other. For now this is check-only: `run_check()` is invoked manually
(the frontend's "AI review" button), trusting the dev not to double-click —
no single-flight lock, background loop, or cron scheduling yet. A future
always-on scheduler would need to add a guard here so overlapping runs of
run_check() can't process the same due condition twice.
"""

from __future__ import annotations

from typing import Protocol, runtime_checkable

import jobs
from dataaccess import ResourceAccess, TimeEventAccess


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
