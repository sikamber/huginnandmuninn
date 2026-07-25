from __future__ import annotations

from datetime import datetime

from sqlalchemy import JSON, Column, String
from sqlmodel import Field

from models.base_models import ItemFields, LevelType


class RecreateRuleFields(ItemFields):
    # All fields optional-with-default — see RecurringTaskTemplateFields for why.
    task_id: str | None = Field(
        default=None,
        foreign_key="task.id",
        description="The current live task this rule watches — fires once that task is marked done.",
    )
    new_title: str | None = None
    new_text: str | None = None
    quest_id: str | None = Field(default=None, foreign_key="quest.id")
    offset_days: int | None = Field(
        default=None, description="Days after completion to set as the new task's start_time"
    )
    energy: LevelType | None = Field(default=None, sa_type=String)
    context_tags: list[str] | None = Field(
        default=None, sa_column=Column(JSON, nullable=True)
    )

    reward_resource_id: str | None = Field(default=None, foreign_key="resource.id")
    reward_skill_id: str | None = Field(default=None, foreign_key="skill.id")
    reward_amount: float | None = None

    active: bool = Field(default=True)

    # Optional: extra resource drain per day while the watched task sits
    # active past its start_time (e.g. "Radar Coverage drains an extra
    # 5/day while Review calendar is overdue").
    overdue_penalty_resource_id: str | None = Field(default=None, foreign_key="resource.id")
    overdue_penalty_rate: float | None = None
    last_penalty_applied_at: datetime | None = Field(
        default=None,
        description="Idempotency stamp for overdue_penalty accrual — same continuous-time "
        "pattern as Resource.last_regen_at, safe to check at any frequency.",
    )


class RecreateRule(RecreateRuleFields, table=True):
    pass
