## Quests without user review


## Questlines without user review


# BROKEN ITEMS

## User review without text

from __future__ import annotations
from models import Task, Quest, QuestLine
from dataaccess import (
    TaskAccess,
    QuestAccess,
    QuestLineAccess,
    GMNoteAccess,
    InboxAccess,
)

UNEVALUATED_ITEMS_PROMPT = """
# Unevaluated items
These tasks, quests and/or quest items were marked done, but not evaluated. Do the following:
- If any items include GM notes that indicate they they should recur, create new items as
  indicated, and add similar GM notes to the new items.
- If any items have other GM notes of the type "mark_done", act on the notes' description
  of what should happen next.
- In light of the finished tasks and the review context, consider if anything is being left
  hanging. If so, use the inbox drop tool to add suggestions for followups.
- mark the items as evaluated
- add a description to the review report with the evaluated tasks and actions you took.\n\n
"""


def gather_notes_for_review() -> list[str]:

    # TODO: Replace this with a fuller prompt, and add review context
    parts = [
        "Handle the following scheduled review items and write a report using the 'write log' agent tool"
    ]

    # TODO: Add checks:
    # - Items without user review (AI-less addition)
    # - Questlines with no GM oversight (prompt to suggest approach in inbox)

    parts.extend(unevaluated_items())

    return parts


def unevaluated_items() -> list[str]:
    """Identify actionables that are done, but not evaluated, and pack
    them with their context"""

    result = []

    tasks = TaskAccess.list(status="done")
    quests = QuestAccess.list(status="done")
    quest_lines = QuestLineAccess.list(status="done")

    described_tasks = [TaskAccess.description(task, "verbose") for task in tasks]
    described_quests = [QuestAccess.description(quest, "verbose") for quest in quests]
    described_quest_lines = [
        QuestLineAccess.description(quest_line, "verbose") for quest_line in quest_lines
    ]
    if not (described_tasks or described_quests or described_quest_lines):
        return []

    result.append(UNEVALUATED_ITEMS_PROMPT)
    result.append(f"# Unevaluated tasks:\n{'\n'.join(described_tasks or ['none'])}\n\n")
    result.append(
        f"# Unevaluated quests:\n{'\n'.join(described_quests or ['none'])}\n\n"
    )
    result.append(
        f"# Unevaluated quest_lines:\n{'\n'.join(described_quest_lines or ['none'])}\n\n"
    )

    return result
