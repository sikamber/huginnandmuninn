from __future__ import annotations
import json
from pydantic_ai.messages import ModelMessagesTypeAdapter

from models import AICall, AICallFields
from dataaccess import ItemAccess
from tool_events import extract_tool_events


class AICallAccess(ItemAccess[AICall, AICallFields]):
    db_model = AICall
    fields_model = AICallFields

    @classmethod
    def log(cls, label: str, result) -> AICall:
        usage = result.usage()
        messages = ModelMessagesTypeAdapter.dump_json(result.all_messages()).decode()
        return cls.create(
            AICallFields(
                title=label,
                request_tokens=usage.request_tokens or 0,
                response_tokens=usage.response_tokens or 0,
                total_tokens=usage.total_tokens or 0,
                messages=messages,
                tool_events=json.dumps(extract_tool_events(result)),
            )
        )
