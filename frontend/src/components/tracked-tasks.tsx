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
    <div className="flex items-center justify-between gap-4">
      <div className="flex items-center gap-2 min-w-0">
        <span className="truncate">{task.title}</span>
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
          className="px-1.5 py-1 rounded border border-gray-500 bg-gray-700 text-gray-200 hover:bg-gray-600 disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {updateTask.isPending ? "…" : <BookmarkSlashIcon className="w-4 h-4" />}
        </button>
        <button
          onClick={() => completeTask.mutate(task.id, { onSuccess: () => notify(task.title, task.rewards) })}
          disabled={completeTask.isPending}
          title="Complete"
          aria-label="Complete"
          className="px-1.5 py-1 rounded border border-green-300 bg-green-100 text-green-800 hover:bg-green-200 disabled:opacity-50 disabled:cursor-not-allowed"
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

  if (error) return <div>Error loading tracked tasks!</div>

  return (
    <div className="w-100 flex flex-col p-4">
      <div className="shrink-0 bg-gray-950 p-4 flex flex-col gap-1 border-2 border-blue-500">
        {trackedTasks.map((t) => {
          return (
            <TrackedTaskLine key={t.id} task={t} />
          )
        })}
      </div>
    </div>
  )


}
