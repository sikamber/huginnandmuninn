"""Shared agent-run dependency type, split out so main.py (the agent + HTTP surface)
and jobs.py (the nightly job, which also drives the agent) can both depend on it
without importing each other."""

from dataclasses import dataclass
from typing import Literal

# Modes actually reachable from the frontend (sent as ChatRequest.mode).
HttpChatMode = Literal["inbox", "review", "quest-log", "available-quests", "progress", "schedule"]

# Full domain the system prompt needs to branch on, including the nightly job's
# own internal, non-HTTP mode.
ChatMode = HttpChatMode | Literal["nightly_review"]


@dataclass
class ChatDeps:
    mode: ChatMode
