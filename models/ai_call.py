from __future__ import annotations
from uuid import uuid4
from sqlmodel import Field

from models.base_models import ItemFields


class AICallFields(ItemFields):
    request_tokens: int = 0
    response_tokens: int = 0
    total_tokens: int = 0
    messages: str = ""


class AICall(AICallFields, table=True):
    id: str = Field(default_factory=lambda: str(uuid4()), primary_key=True)
