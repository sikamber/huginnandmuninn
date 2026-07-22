import { useActiveActionables } from "../queries/actionables.ts"
import type { Task } from "../queries/actionables";
import { useCompleteTask, useUpdateTask } from "../mutations/actionables.ts"

import { ThreatChip, BatteryChip, DueChip } from "./chips.tsx"
import { RewardBadges } from "./reward-badges.tsx"
import { useRewardToast } from "./reward-toast"
import { isFuture } from "../start-time"
import { BookmarkSlashIcon, CheckIcon } from "@heroicons/react/24/outline"


function TrackedTaskLine({ task }: { task: Task }) {
  const { threatLevel, energy, deadline, rewards } = task
  const completeTask = useCompleteTask()
  const updateTask = useUpdateTask()
  const { notify } = useRewardToast()

  return (
    <div className="flex items-center justify-between gap-4 py-1">
      <div className="flex items-center gap-2 min-w-0">
        <span className="truncate text-sm text-[var(--c-text-primary)]">{task.title}</span>
        {threatLevel && < ThreatChip level={threatLevel} />}
        {energy && < BatteryChip level={energy} />}
        {deadline && < DueChip deadlineIso={deadline} />}
        <RewardBadges rewards={rewards} />
      </div>
      <div className="flex items-center gap-2 shrink-0">
        <button
          onClick={() => updateTask.mutate({ taskId: task.id, status: "active" })}
          disabled={updateTask.isPending}
          title="Untrack"
          aria-label="Untrack"
          className="px-1.5 py-1 border border-[var(--c-border)] bg-[var(--c-bg-muted)] text-[var(--c-text-secondary)] hover:bg-[var(--c-bg-panel-raised)] disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {updateTask.isPending ? "…" : <BookmarkSlashIcon className="w-4 h-4" />}
        </button>
        <button
          onClick={() => completeTask.mutate(task.id, { onSuccess: () => notify(task.title, task.rewards) })}
          disabled={completeTask.isPending}
          title="Complete"
          aria-label="Complete"
          className="px-1.5 py-1 border border-[var(--c-success)]/40 bg-[var(--c-success)]/10 text-[var(--c-success)] hover:bg-[var(--c-success)]/20 disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {completeTask.isPending ? "…" : <CheckIcon className="w-4 h-4" />}
        </button>
      </div>
    </div>
  )
}

export function TrackedTasks() {
  const { data, error } = useActiveActionables()


  const { tasks } = data ?? { tasks: [] }

  const trackedTasks = tasks.filter(t => t.status === "tracked" && !isFuture(t.startTime))

  if (!tasks) return null

  if (error) return <div className="text-[var(--c-danger)] text-sm">Error loading tracked tasks!</div>

  return (
    <div className="hud-panel hud-frame hud-clip">
      <div className="hud-panel-header">Tracked</div>
      <div className="flex flex-col gap-1 p-3">
        {trackedTasks.length === 0
          ? <div className="text-xs text-[var(--c-text-dim)] py-1">nothing tracked</div>
          : trackedTasks.map((t) => <TrackedTaskLine key={t.id} task={t} />)}
      </div>
    </div>
  )
}
