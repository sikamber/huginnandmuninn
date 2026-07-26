import { useState } from "react";
import type { Energy } from "./sidebar";
import { useActiveActionables, useGetQuestsForQuestLine, useGetTasksForQuest } from "../queries/actionables";
import type { Task, Quest, QuestLine } from "../queries/actionables";
import { useUpdateTask, useUpdateQuest, useUpdateQuestLine } from "../mutations/actionables";
import { ActionableLeafRow, ActionableGroupHeader, type RowButton } from "./actionable-row";
import { ActionableEditModal, type EditTarget } from "./actionable-edit-modal";
import { isFuture, hasEnded, compareTimeline, sortByTimeline } from "../start-time";
import { AiChat } from "./ai-chat";
import { PencilSquareIcon, PlayIcon } from "@heroicons/react/24/outline";

function isTaskShown(t: Task): boolean {
  return t.status === "available";
}

type QuestGroup = { quest: Quest; tasks: Task[]; primary: boolean };
type QuestLineGroup = { questLine: QuestLine; quests: QuestGroup[]; primary: boolean };

function TaskRow({ task, onEdit }: { task: Task; onEdit: () => void }) {
  const updateTask = useUpdateTask();

  const buttons: RowButton[] = [
    { label: "Accept", icon: PlayIcon, onClick: () => updateTask.mutate({ taskId: task.id, status: "active" }), pending: updateTask.isPending },
    { label: "Edit", icon: PencilSquareIcon, variant: "muted", onClick: onEdit },
  ];

  return (
    <ActionableLeafRow
      title={task.title}
      energy={task.energy}
      deadline={task.deadline}
      startTime={task.startTime}
      rewards={task.rewards}
      buttons={buttons}
      dimmed={isFuture(task.startTime) || hasEnded(task.endTime)}
    />
  );
}

function QuestSection({ group, onEditQuest, onEditTask }: {
  group: QuestGroup;
  onEditQuest: (q: Quest) => void;
  onEditTask: (t: Task) => void;
}) {
  const updateQuest = useUpdateQuest();
  const { quest, tasks, primary } = group;

  const buttons: RowButton[] = primary
    ? [
      { label: "Accept", icon: PlayIcon, onClick: () => updateQuest.mutate({ questId: quest.id, status: "active" }), pending: updateQuest.isPending },
      { label: "Edit", icon: PencilSquareIcon, variant: "muted", onClick: () => onEditQuest(quest) },
    ]
    : [{ label: "Edit", icon: PencilSquareIcon, variant: "muted", onClick: () => onEditQuest(quest) }];

  return (
    <div>
      <ActionableGroupHeader
        title={quest.title}
        threatLevel={quest.threatLevel}
        deadline={quest.deadline}
        startTime={quest.startTime}
        rewards={quest.rewards}
        buttons={buttons}
        dimmed={!primary || isFuture(quest.startTime)}
        indent={1}
      />
      <div className="pl-6">
        {tasks.length === 0
          ? <div className="text-xs text-[var(--c-text-dim)] py-1">no tasks</div>
          : tasks.map((t) => <TaskRow key={t.id} task={t} onEdit={() => onEditTask(t)} />)}
      </div>
    </div>
  );
}

function QuestLineSection({ group, onEditQuestLine, onEditQuest, onEditTask }: {
  group: QuestLineGroup;
  onEditQuestLine: (ql: QuestLine) => void;
  onEditQuest: (q: Quest) => void;
  onEditTask: (t: Task) => void;
}) {
  const updateQuestLine = useUpdateQuestLine();
  const { questLine, quests, primary } = group;

  const buttons: RowButton[] = primary
    ? [
      { label: "Accept", icon: PlayIcon, onClick: () => updateQuestLine.mutate({ questLineId: questLine.id, status: "active" }), pending: updateQuestLine.isPending },
      { label: "Edit", icon: PencilSquareIcon, variant: "muted", onClick: () => onEditQuestLine(questLine) },
    ]
    : [{ label: "Edit", icon: PencilSquareIcon, variant: "muted", onClick: () => onEditQuestLine(questLine) }];

  return (
    <div className="mb-3">
      <ActionableGroupHeader
        title={questLine.title}
        deadline={questLine.deadline}
        startTime={questLine.startTime}
        buttons={buttons}
        dimmed={!primary || isFuture(questLine.startTime)}
      />
      <div className="pl-3">
        {quests.length === 0
          ? <div className="text-xs text-[var(--c-text-dim)] py-1">no quests</div>
          : quests.map((g) => <QuestSection key={g.quest.id} group={g} onEditQuest={onEditQuest} onEditTask={onEditTask} />)}
      </div>
    </div>
  );
}

export function AvailableQuestsPage({ energy }: { energy: Energy | null }) {
  const { data, error } = useActiveActionables();
  const getQuestsForQuestLine = useGetQuestsForQuestLine();
  const getTasksForQuest = useGetTasksForQuest();
  const [editing, setEditing] = useState<EditTarget | null>(null);

  const allTasks = data?.tasks ?? [];
  const allQuests = data?.quests ?? [];
  const allQuestLines = data?.questLines ?? [];

  const questGroups = new Map<string, QuestGroup>();
  for (const quest of allQuests) {
    const tasks = sortByTimeline(getTasksForQuest(quest.id).filter(isTaskShown));
    const primary = quest.status === "available";
    if (primary || tasks.length > 0) {
      questGroups.set(quest.id, { quest, tasks, primary });
    }
  }

  const questLineGroups = new Map<string, QuestLineGroup>();
  for (const questLine of allQuestLines) {
    const quests = getQuestsForQuestLine(questLine.id)
      .map((q) => questGroups.get(q.id))
      .filter((g): g is QuestGroup => !!g)
      .sort((a, b) => compareTimeline(a.quest, b.quest));
    const primary = questLine.status === "available";
    if (primary || quests.length > 0) {
      questLineGroups.set(questLine.id, { questLine, quests, primary });
    }
  }

  const nestedQuestIds = new Set<string>();
  for (const g of questLineGroups.values()) for (const qg of g.quests) nestedQuestIds.add(qg.quest.id);
  const standaloneQuestGroups = [...questGroups.values()]
    .filter((g) => !nestedQuestIds.has(g.quest.id))
    .sort((a, b) => compareTimeline(a.quest, b.quest));

  const nestedTaskIds = new Set<string>();
  for (const g of questGroups.values()) for (const t of g.tasks) nestedTaskIds.add(t.id);
  const ungroupedTasks = sortByTimeline(allTasks.filter(isTaskShown).filter((t) => !nestedTaskIds.has(t.id)));

  const sortedQuestLineGroups = [...questLineGroups.values()].sort((a, b) => compareTimeline(a.questLine, b.questLine));

  function getContext() {
    const lines = ["[Currently available quests/tasks:"];
    for (const g of sortedQuestLineGroups) {
      lines.push(`Questline "${g.questLine.title}"${g.primary ? " (available)" : " (shown for context)"}`);
      for (const qg of g.quests) {
        lines.push(`  Quest "${qg.quest.title}" (${qg.quest.status})`);
        for (const t of qg.tasks) lines.push(`    Task "${t.title}" (${t.status})`);
      }
    }
    for (const g of standaloneQuestGroups) {
      lines.push(`Quest "${g.quest.title}" (${g.quest.status})`);
      for (const t of g.tasks) lines.push(`  Task "${t.title}" (${t.status})`);
    }
    if (ungroupedTasks.length > 0) {
      lines.push("Unassigned tasks:");
      for (const t of ungroupedTasks) lines.push(`  Task "${t.title}" (${t.status})`);
    }
    lines.push("]");
    return lines.join("\n") + "\n";
  }

  if (error) return <div>Error loading available quests!</div>;
  if (!data) return <div className="text-[var(--c-text-dim)]">Loading…</div>;

  return (
    <div>
      {sortedQuestLineGroups.map((g) => (
        <QuestLineSection
          key={g.questLine.id}
          group={g}
          onEditQuestLine={(ql) => setEditing({ type: "questLine", item: ql })}
          onEditQuest={(q) => setEditing({ type: "quest", item: q })}
          onEditTask={(t) => setEditing({ type: "task", item: t })}
        />
      ))}

      {standaloneQuestGroups.map((g) => (
        <QuestSection
          key={g.quest.id}
          group={g}
          onEditQuest={(q) => setEditing({ type: "quest", item: q })}
          onEditTask={(t) => setEditing({ type: "task", item: t })}
        />
      ))}

      {ungroupedTasks.length > 0 && (
        <div className="mt-3">
          <div className="font-mono font-bold text-sm uppercase tracking-wide border-b border-[var(--c-border)] py-1 text-[var(--c-text-primary)]">Unassigned tasks</div>
          {ungroupedTasks.map((t) => (
            <TaskRow key={t.id} task={t} onEdit={() => setEditing({ type: "task", item: t })} />
          ))}
        </div>
      )}

      {questLineGroups.size === 0 && standaloneQuestGroups.length === 0 && ungroupedTasks.length === 0 && (
        <div className="text-[var(--c-text-dim)] text-sm">Nothing available right now.</div>
      )}

      {editing && (
        <ActionableEditModal
          target={editing}
          allQuests={allQuests}
          allQuestLines={allQuestLines}
          onClose={() => setEditing(null)}
        />
      )}

      <AiChat mode="available-quests" energy={energy} getContext={getContext} />
    </div>
  );
}
