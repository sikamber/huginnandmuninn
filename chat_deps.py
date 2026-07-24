"""Shared agent-run dependency type and model settings, split out so main.py (the
agent + HTTP surface) and jobs.py (the nightly job, which also drives the agent)
can both depend on them without importing each other."""

from dataclasses import dataclass
from typing import Literal

from pydantic_ai.models.anthropic import AnthropicModelSettings

# Modes actually reachable from the frontend (sent as ChatRequest.mode).
HttpChatMode = Literal["inbox", "review", "quest-log", "available-quests", "progress", "schedule"]

# Full domain the system prompt needs to branch on, including the nightly job's
# own internal, non-HTTP mode.
ChatMode = HttpChatMode | Literal["nightly_review"]


@dataclass
class ChatDeps:
    mode: ChatMode


# Every agent.run() call site should pass this. Three things are cached, and they
# matter most for exactly the multi-turn tool-calling runs (nightly review,
# time-engine handlers) that resend a growing transcript many times in one run:
# - anthropic_cache_tool_definitions / _instructions: the (large, identical every
#   call) tool schemas and system prompt.
# - anthropic_cache: a rolling breakpoint that moves forward as the conversation
#   grows, so each new turn only pays full price for what's new since the last
#   turn instead of reprocessing the entire accumulated tool-call/tool-result
#   history — this is the dominant cost in a long agentic loop, not the static
#   prefix above.
CACHE_SETTINGS = AnthropicModelSettings(
    anthropic_cache_tool_definitions="1h",
    anthropic_cache_instructions="1h",
    anthropic_cache="1h",
)
