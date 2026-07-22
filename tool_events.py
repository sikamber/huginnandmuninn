"""Human-readable summaries of what an agent run's tool calls actually did.

Shared by main.py (surfaced live in the chat UI) and dataaccess/ai_call_access.py
(persisted alongside every logged AI call, so the activity log doesn't require
digging through the raw message JSON to see what changed).
"""

from __future__ import annotations
import json
from typing import Any

from pydantic_ai.messages import ToolCallPart, ToolReturnPart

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
    "create_skill_tree": "Skill tree created",
    "update_skill_tree": "Skill tree updated",
    "create_skill": "Skill created",
    "update_skill": "Skill updated",
    "create_resource": "Resource created",
    "update_resource": "Resource updated",
    "spend_resource": "Resource spent",
    "set_rewards": "Rewards set",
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
    "skill_id",
    "skill_tree_id",
    "resource_id",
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
    "create_skill_tree",
    "create_skill",
    "create_resource",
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
