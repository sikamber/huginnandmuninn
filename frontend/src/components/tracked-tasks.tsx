import { useActiveActionables } from "../queries/actionables.ts"
import type { Task } from "../queries/actionables";
import { useCompleteTask } from "../mutations/actionables.ts"

import { ThreatChip, BatteryChip, DueChip } from "./chips.tsx"


function TrackedTaskLine({ task }: { task: Task }) {
  const { threatLevel, energy, deadline } = task
  const completeTask = useCompleteTask()

  return (
    <div className="flex items-center justify-between gap-4">
      <div className="flex items-center gap-2 min-w-0">
        <span className="truncate">{task.title}</span>
        {threatLevel && < ThreatChip level={threatLevel} />}
        {energy && < BatteryChip level={energy} />}
        {deadline && < DueChip deadlineIso={deadline} />}
      </div>
      <div className="flex items-center gap-2 shrink-0">
        <button
          onClick={() => completeTask.mutate(task.id)}
          disabled={completeTask.isPending}
          className="text-xs px-2 py-1 rounded border border-green-300 bg-green-100 text-green-800 hover:bg-green-200 disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {completeTask.isPending ? "…" : "Complete"}
        </button>
      </div>
    </div>
  )
}

export function TrackedTasks() {
  const { data, error } = useActiveActionables()


  const { tasks } = data ?? { tasks: [] }

  const trackedTasks = tasks.filter(t => t.status === "tracked")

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
