import { useState } from "react"
import { useActiveActionables } from "../queries/actionables.ts"
import type { Task } from "../queries/actionables"
import { useCompleteTask, useUpdateTask } from "../mutations/actionables.ts"

import { ThreatChip, BatteryChip, DueChip, StartChip } from "./chips.tsx"
import { RewardBadges } from "./reward-badges.tsx"
import { useRewardToast } from "./reward-toast"
import { isLaterToday, isTomorrowOrLater } from "../start-time"
import { BookmarkIcon, CheckIcon } from "@heroicons/react/24/outline"


function ContextTaskLine({ task }: { task: Task }) {
  const { threatLevel, energy, deadline, startTime, rewards } = task
  const completeTask = useCompleteTask()
  const updateTask = useUpdateTask()
  const { notify } = useRewardToast()
  const dimmed = isLaterToday(startTime)

  return (
    <div className="flex items-center justify-between gap-4 py-1" style={{ opacity: dimmed ? 0.5 : 1 }}>
      <div className="flex items-center gap-2 min-w-0">
        <span className="truncate text-sm text-[var(--c-text-primary)]">{task.title}</span>
        {threatLevel && < ThreatChip level={threatLevel} />}
        {energy && < BatteryChip level={energy} />}
        {deadline && < DueChip deadlineIso={deadline} />}
        {startTime && <StartChip startTimeIso={startTime} />}
        <RewardBadges rewards={rewards} />
      </div>
      <div className="flex items-center gap-2 shrink-0">
        <button
          onClick={() => updateTask.mutate({ taskId: task.id, status: "tracked" })}
          disabled={updateTask.isPending}
          title="Track"
          aria-label="Track"
          className="px-1.5 py-1 border border-[var(--c-accent)]/40 bg-[var(--c-accent)]/10 text-[var(--c-accent)] hover:bg-[var(--c-accent)]/20 disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {updateTask.isPending ? "…" : <BookmarkIcon className="w-4 h-4" />}
        </button>
        <button
          onClick={() => completeTask.mutate(task.id, { onSuccess: () => notify(task.title, task.rewards) })}
          disabled={completeTask.isPending}
          title="Finish"
          aria-label="Finish"
          className="px-1.5 py-1 border border-[var(--c-success)]/40 bg-[var(--c-success)]/10 text-[var(--c-success)] hover:bg-[var(--c-success)]/20 disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {completeTask.isPending ? "…" : <CheckIcon className="w-4 h-4" />}
        </button>
      </div>
    </div>
  )
}

export function ContextTasks() {
  const { data, error } = useActiveActionables()
  const [selectedTag, setSelectedTag] = useState("")

  const { tasks } = data ?? { tasks: [] }

  const contextTags = Array.from(
    new Set(
      tasks
        .filter(t => (t.status === "active" || t.status === "tracked") && !isTomorrowOrLater(t.startTime))
        .flatMap(t => t.contextTags ?? [])
    )
  ).sort()

  const shownTasks = selectedTag
    ? tasks
      .filter(t => t.status === "active" && (t.contextTags ?? []).includes(selectedTag) && !isTomorrowOrLater(t.startTime))
      .sort((a, b) => {
        const aLater = isLaterToday(a.startTime) ? 1 : 0
        const bLater = isLaterToday(b.startTime) ? 1 : 0
        if (aLater !== bLater) return aLater - bLater
        // Both in the "starts later today" group — order by actual start time.
        if (aLater && a.startTime && b.startTime) {
          return new Date(a.startTime).getTime() - new Date(b.startTime).getTime()
        }
        return 0
      })
    : []

  if (!tasks) return null

  if (error) return <div className="text-[var(--c-danger)] text-sm">Error loading context tasks!</div>

  return (
    <div className="hud-panel hud-frame hud-clip">
      <div className="hud-panel-header">Context</div>
      <div className="flex flex-col gap-2 p-3">
        <select
          value={selectedTag}
          onChange={(e) => setSelectedTag(e.target.value)}
          className="text-xs font-mono px-2 py-1 border border-[var(--c-input-border)] bg-[var(--c-input-bg)] text-[var(--c-text-primary)] hud-glow-focus"
        >
          <option value="">None</option>
          {contextTags.map((tag) => <option key={tag} value={tag}>{tag}</option>)}
        </select>
        {shownTasks.map((t) => (
          <ContextTaskLine key={t.id} task={t} />
        ))}
      </div>
    </div>
  )
}
