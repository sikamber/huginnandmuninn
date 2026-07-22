from __future__ import annotations

from models.base_models import ItemFields


class AICallFields(ItemFields):
    request_tokens: int = 0
    response_tokens: int = 0
    total_tokens: int = 0
    messages: str = ""
    tool_events: str = ""


class AICall(AICallFields, table=True):
    pass
