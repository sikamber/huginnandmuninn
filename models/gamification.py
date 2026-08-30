from __future__ import annotations

from datetime import datetime

from sqlalchemy import String
from sqlmodel import Field

from models.base_models import ItemFields
from gamification import RegenMode

ACKNOWLEDGED_LEVEL_DESCRIPTION = (
    "Highest level the user has been shown a celebration for. A level-up is pending "
    "whenever the computed level exceeds this watermark — because it is derived rather "
    "than event-driven, every path that grants XP is covered automatically"
)


class CharacterClassFields(ItemFields):
    """A character class — the top tier of the skill hierarchy, owning skill
    trees the way trees own skills. Named CharacterClass because `class` is a
    keyword; the table is `characterclass`."""

    unlocked_at: datetime | None = Field(
        default=None,
        description="When the user unlocked this class. Null means known but still locked",
    )
    acknowledged_level: int = Field(
        default=0, description=ACKNOWLEDGED_LEVEL_DESCRIPTION
    )


class CharacterClass(CharacterClassFields, table=True):
    pass


class SkillTreeFields(ItemFields):
    character_class_id: str | None = Field(
        default=None, foreign_key="characterclass.id"
    )
    acknowledged_level: int = Field(
        default=0, description=ACKNOWLEDGED_LEVEL_DESCRIPTION
    )


class SkillTree(SkillTreeFields, table=True):
    pass


class SkillFields(ItemFields):
    skill_tree_id: str | None = Field(default=None, foreign_key="skilltree.id")
    xp: int = Field(default=0, description="Only changes through granted rewards")
    acknowledged_level: int = Field(
        default=0, description=ACKNOWLEDGED_LEVEL_DESCRIPTION
    )


class Skill(SkillFields, table=True):
    pass


class ResourceFields(ItemFields):
    amount: float = 0
    maximum: float = Field(default=100, description="Upper bound amount is clamped to")
    positive: bool = Field(
        default=True, description="Whether more of this resource is good (positive) or bad (negative)"
    )
    active: bool = Field(default=True, description="Whether this resource is currently in use")
    resource_group: str | None = Field(
        default=None, description="Optional label for grouping related resources"
    )
    regen_mode: RegenMode = Field(
        default="none",
        sa_type=String,
        description="Automatic adjustment applied continuously (checked whenever the time engine "
        "runs, not just nightly): fixed rate/day, or proportional to the gap from default_amount",
    )
    regen_rate: float = Field(
        default=0,
        description="fixed: amount added per day, applied proportionally to elapsed time (negative "
        "= decay). proportional: fraction of the gap to default_amount closed per day, compounded "
        "continuously over elapsed time",
    )
    default_amount: float | None = Field(
        default=None, description="Setpoint that automatic adjustment moves toward"
    )
    last_regen_at: datetime | None = Field(
        default=None, description="Last moment automatic adjustment was applied"
    )


class Resource(ResourceFields, table=True):
    pass


class RewardFields(ItemFields):
    target_id: str | None = Field(
        default=None, description="Task or quest this reward is attached to"
    )
    skill_id: str | None = Field(default=None, foreign_key="skill.id")
    resource_id: str | None = Field(default=None, foreign_key="resource.id")
    amount: float = 0
    granted_at: datetime | None = Field(
        default=None, description="Set once granted — grants never apply twice"
    )


class Reward(RewardFields, table=True):
    pass
