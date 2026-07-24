import { useState } from "react";
import type { Energy } from "./sidebar";
import { useActiveActionables } from "../queries/actionables";
import type { Task } from "../queries/actionables";
import { useCompleteTask } from "../mutations/actionables";
import { ActionableLeafRow, type RowButton } from "./actionable-row";
import { ActionableEditModal, type EditTarget } from "./actionable-edit-modal";
import { useRewardToast } from "./reward-toast";
import { isFuture, hasEnded, isToday } from "../start-time";
import { AiChat } from "./ai-chat";
import { CheckIcon, PencilSquareIcon } from "@heroicons/react/24/outline";

function formatTime(iso: string): string {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function ScheduleRow({ task, onEdit }: { task: Task; onEdit: () => void }) {
  const completeTask = useCompleteTask();
  const { notify } = useRewardToast();
  const completed = task.status === "done" || task.status === "evaluated";

  const buttons: RowButton[] = completed
    ? [{ label: "Edit", icon: PencilSquareIcon, variant: "muted", onClick: onEdit }]
    : [
      { label: "Finish", icon: CheckIcon, variant: "success", onClick: () => completeTask.mutate(task.id, { onSuccess: () => notify(task.title, task.rewards) }), pending: completeTask.isPending },
      { label: "Edit", icon: PencilSquareIcon, variant: "muted", onClick: onEdit },
    ];

  return (
    <ActionableLeafRow
      title={`${formatTime(task.startTime!)}–${formatTime(task.endTime!)}  ${task.title}`}
      energy={task.energy}
      deadline={task.deadline}
      startTime={task.startTime}
      rewards={task.rewards}
      buttons={buttons}
      dimmed={isFuture(task.startTime) || hasEnded(task.endTime) || completed}
      strikethrough={completed}
    />
  );
}

export function SchedulePage({ energy }: { energy: Energy | null }) {
  const { data, error } = useActiveActionables();
  const [editing, setEditing] = useState<EditTarget | null>(null);

  const tasks = (data?.tasks ?? [])
    .filter((t) => t.startTime && t.endTime && isToday(t.startTime))
    .sort((a, b) => new Date(a.startTime!).getTime() - new Date(b.startTime!).getTime());

  function getContext() {
    if (tasks.length === 0) return "[Today's schedule: nothing scheduled.]\n";
    const lines = ["[Today's schedule:"];
    for (const t of tasks) {
      lines.push(`  ${formatTime(t.startTime!)}–${formatTime(t.endTime!)} "${t.title}" (${t.status})`);
    }
    lines.push("]");
    return lines.join("\n") + "\n";
  }

  if (error) return <div className="text-[var(--c-danger)] text-sm">Error loading schedule!</div>;
  if (!data) return <div className="text-[var(--c-text-dim)]">Loading…</div>;

  return (
    <div>
      {tasks.length === 0
        ? <div className="text-[var(--c-text-dim)] text-sm">Nothing scheduled for today.</div>
        : tasks.map((t) => <ScheduleRow key={t.id} task={t} onEdit={() => setEditing({ type: "task", item: t })} />)}

      {editing && (
        <ActionableEditModal
          target={editing}
          allQuests={data.quests}
          allQuestLines={data.questLines}
          onClose={() => setEditing(null)}
        />
      )}

      <AiChat mode="schedule" energy={energy} getContext={getContext} />
    </div>
  );
}
