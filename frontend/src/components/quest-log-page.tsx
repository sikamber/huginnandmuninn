import { useState } from "react";
import type { Energy } from "./sidebar";
import { useActiveActionables, useGetQuestsForQuestLine, useGetTasksForQuest } from "../queries/actionables";
import type { Task, Quest, QuestLine } from "../queries/actionables";
import { useUpdateTask, useUpdateQuest, useCompleteTask } from "../mutations/actionables";
import { ActionableLeafRow, ActionableGroupHeader, type RowButton } from "./actionable-row";
import { ActionableEditModal, type EditTarget } from "./actionable-edit-modal";
import { useRewardToast } from "./reward-toast";
import { isFuture } from "../start-time";
import { AiChat } from "./ai-chat";
import { BookmarkIcon, BookmarkSlashIcon, CheckIcon, PencilSquareIcon } from "@heroicons/react/24/outline";

function isTaskShown(t: Task): boolean {
  return t.status === "active" || t.status === "tracked";
}

type QuestGroup = { quest: Quest; tasks: Task[]; primary: boolean };
type QuestLineGroup = { questLine: QuestLine; quests: QuestGroup[]; primary: boolean };

function TaskRow({ task, onEdit }: { task: Task; onEdit: () => void }) {
  const updateTask = useUpdateTask();
  const completeTask = useCompleteTask();
  const { notify } = useRewardToast();

  const buttons: RowButton[] = [
    task.status === "active"
      ? { label: "Track", icon: BookmarkIcon, onClick: () => updateTask.mutate({ taskId: task.id, status: "tracked" }), pending: updateTask.isPending }
      : { label: "Untrack", icon: BookmarkSlashIcon, onClick: () => updateTask.mutate({ taskId: task.id, status: "active" }), pending: updateTask.isPending },
    { label: "Finish", icon: CheckIcon, variant: "success", onClick: () => completeTask.mutate(task.id, { onSuccess: () => notify(task.title, task.rewards) }), pending: completeTask.isPending },
    { label: "Edit", icon: PencilSquareIcon, variant: "muted", onClick: onEdit },
  ];

  return (
    <ActionableLeafRow
      title={task.title}
      threatLevel={task.threatLevel}
      energy={task.energy}
      deadline={task.deadline}
      startTime={task.startTime}
      rewards={task.rewards}
      buttons={buttons}
      dimmed={isFuture(task.startTime)}
    />
  );
}

function QuestSection({ group, onEditQuest, onEditTask }: {
  group: QuestGroup;
  onEditQuest: (q: Quest) => void;
  onEditTask: (t: Task) => void;
}) {
  const updateQuest = useUpdateQuest();
  const { notify } = useRewardToast();
  const { quest, tasks, primary } = group;

  const buttons: RowButton[] = primary
    ? [
      quest.status === "active"
        ? { label: "Track", icon: BookmarkIcon, onClick: () => updateQuest.mutate({ questId: quest.id, status: "tracked" }), pending: updateQuest.isPending }
        : { label: "Untrack", icon: BookmarkSlashIcon, onClick: () => updateQuest.mutate({ questId: quest.id, status: "active" }), pending: updateQuest.isPending },
      { label: "Finish", icon: CheckIcon, variant: "success", onClick: () => updateQuest.mutate({ questId: quest.id, status: "done" }, { onSuccess: () => notify(quest.title, quest.rewards) }), pending: updateQuest.isPending },
      { label: "Edit", icon: PencilSquareIcon, variant: "muted", onClick: () => onEditQuest(quest) },
    ]
    : [{ label: "Edit", icon: PencilSquareIcon, variant: "muted", onClick: () => onEditQuest(quest) }];

  return (
    <div>
      <ActionableGroupHeader
        title={quest.title}
        threatLevel={quest.threatLevel}
        energy={quest.energy}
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
  const { questLine, quests, primary } = group;

  return (
    <div className="mb-3">
      <ActionableGroupHeader
        title={questLine.title}
        threatLevel={questLine.threatLevel}
        energy={questLine.energy}
        deadline={questLine.deadline}
        startTime={questLine.startTime}
        buttons={[{ label: "Edit", icon: PencilSquareIcon, variant: "muted", onClick: () => onEditQuestLine(questLine) }]}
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

export function QuestLogPage({ energy }: { energy: Energy | null }) {
  const { data, error } = useActiveActionables();
  const getQuestsForQuestLine = useGetQuestsForQuestLine();
  const getTasksForQuest = useGetTasksForQuest();
  const [editing, setEditing] = useState<EditTarget | null>(null);

  const allTasks = data?.tasks ?? [];
  const allQuests = data?.quests ?? [];
  const allQuestLines = data?.questLines ?? [];

  const questGroups = new Map<string, QuestGroup>();
  for (const quest of allQuests) {
    const tasks = getTasksForQuest(quest.id).filter(isTaskShown);
    const primary = quest.status === "active" || quest.status === "tracked";
    if (primary || (quest.status === "available" && tasks.length > 0)) {
      questGroups.set(quest.id, { quest, tasks, primary });
    }
  }

  const questLineGroups = new Map<string, QuestLineGroup>();
  for (const questLine of allQuestLines) {
    const quests = getQuestsForQuestLine(questLine.id)
      .map((q) => questGroups.get(q.id))
      .filter((g): g is QuestGroup => !!g);
    const primary = questLine.status === "active" || questLine.status === "tracked";
    if (primary || (questLine.status === "available" && quests.length > 0)) {
      questLineGroups.set(questLine.id, { questLine, quests, primary });
    }
  }

  const nestedQuestIds = new Set<string>();
  for (const g of questLineGroups.values()) for (const qg of g.quests) nestedQuestIds.add(qg.quest.id);
  const standaloneQuestGroups = [...questGroups.values()].filter((g) => !nestedQuestIds.has(g.quest.id));

  const nestedTaskIds = new Set<string>();
  for (const g of questGroups.values()) for (const t of g.tasks) nestedTaskIds.add(t.id);
  const ungroupedTasks = allTasks.filter(isTaskShown).filter((t) => !nestedTaskIds.has(t.id));

  function getContext() {
    const lines = ["[Current quest log (active/tracked items):"];
    for (const g of questLineGroups.values()) {
      lines.push(`Questline "${g.questLine.title}"${g.primary ? "" : " (available, shown for context)"}`);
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

  if (error) return <div>Error loading quest log!</div>;
  if (!data) return <div className="text-[var(--c-text-dim)]">Loading…</div>;

  return (
    <div>
      {[...questLineGroups.values()].map((g) => (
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
        <div className="text-[var(--c-text-dim)] text-sm">Nothing active or tracked right now.</div>
      )}

      {editing && (
        <ActionableEditModal
          target={editing}
          allQuests={allQuests}
          allQuestLines={allQuestLines}
          onClose={() => setEditing(null)}
        />
      )}

      <AiChat mode="quest-log" energy={energy} getContext={getContext} />
    </div>
  );
}
