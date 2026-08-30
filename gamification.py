"""Pure level-curve and resource-regen math. No DB or framework imports.

Level curve: level n costs `base * n` XP on top of the previous level, so the
cumulative XP to reach level n is the triangular number base * n(n+1)/2
(100 / 300 / 600 ... for skills). Skill trees use the same curve on the total
XP of their skills, with a 10x base (1000 / 3000 / 6000 ...), and character
classes use it again on the total XP of their trees, with another 10x
(10000 / 30000 / 60000 ...). Levels are always computed from XP, never stored,
so tuning these constants re-levels everything.
"""

from __future__ import annotations

from typing import Literal

SKILL_LEVEL_BASE = 100
TREE_LEVEL_BASE = SKILL_LEVEL_BASE * 10
CLASS_LEVEL_BASE = TREE_LEVEL_BASE * 10

RegenMode = Literal["none", "fixed", "proportional"]


def cumulative_xp_for_level(level: int, base: int) -> int:
    return base * level * (level + 1) // 2


def level_for_xp(xp: float, base: int) -> int:
    level = 0
    while cumulative_xp_for_level(level + 1, base) <= xp:
        level += 1
    return level


def level_progress(xp: float, base: int) -> dict:
    level = level_for_xp(xp, base)
    return {
        "level": level,
        "xp_into_level": xp - cumulative_xp_for_level(level, base),
        "xp_for_next_level": base * (level + 1),
    }


def regen_amount(
    mode: RegenMode,
    amount: float,
    rate: float,
    default_amount: float | None,
    elapsed_days: float,
    maximum: float,
) -> float:
    """New amount for a resource after `elapsed_days` days (may be fractional —
    this runs continuously, not once a day, so half an hour is 1/48) of
    automatic adjustment.

    fixed: rate is added per day (negative = decay), applied proportionally to
    elapsed_days. If default_amount is set, the change stops at that setpoint
    instead of overshooting it.
    proportional: each day closes `rate` (a fraction in (0, 1]) of the gap
    between the current amount and default_amount, compounded continuously
    over elapsed_days.
    Amounts are always clamped to [0, maximum].
    """
    if elapsed_days <= 0 or mode == "none" or rate == 0:
        return min(max(amount, 0.0), maximum)
    if mode == "fixed":
        new = amount + rate * elapsed_days
        if default_amount is not None:
            if rate > 0 and amount < default_amount:
                new = min(new, default_amount)
            elif rate < 0 and amount > default_amount:
                new = max(new, default_amount)
            elif (rate > 0) == (amount >= default_amount):
                # Already at or past the setpoint in the direction of change.
                new = amount
    elif mode == "proportional":
        default = default_amount or 0
        new = default + (amount - default) * (1 - rate) ** elapsed_days
    else:
        return min(max(amount, 0.0), maximum)
    return min(max(new, 0.0), maximum)
