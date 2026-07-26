import { useActiveActionables } from "../queries/actionables"
import type { Task } from "../queries/actionables"
import { useTimeEvents } from "../queries/time-events"
import type { TimeEvent } from "../queries/time-events"
import { useCompleteTask } from "../mutations/actionables"
import { BatteryChip, DueChip } from "./chips"
import { RewardBadges } from "./reward-badges"
import { useRewardToast } from "./reward-toast"
import { isNow, sortByTimeline } from "../start-time"
import { CheckIcon, BoltIcon } from "@heroicons/react/24/outline"

function formatTime(iso: string): string {
  const d = new Date(iso)
  const pad = (n: number) => String(n).padStart(2, "0")
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`
}

function NowEventLine({ event }: { event: TimeEvent }) {
  return (
    <div className="flex items-center gap-2 py-1">
      <BoltIcon className="w-3.5 h-3.5 text-[var(--c-info)] shrink-0" />
      <span className="font-mono text-xs text-[var(--c-text-muted)] shrink-0">
        {formatTime(event.startTime)}–{formatTime(event.endTime)}
      </span>
      <span className="truncate text-sm text-[var(--c-info)]">{event.title}</span>
    </div>
  )
}

function NowTaskLine({ task }: { task: Task }) {
  const completeTask = useCompleteTask()
  const { notify } = useRewardToast()

  return (
    <div className="flex items-center justify-between gap-4 py-1">
      <div className="flex items-center gap-2 min-w-0">
        <span className="font-mono text-xs text-[var(--c-text-muted)] shrink-0">
          {formatTime(task.startTime!)}–{formatTime(task.endTime!)}
        </span>
        <span className="truncate text-sm text-[var(--c-text-primary)]">{task.title}</span>
        {task.energy && <BatteryChip level={task.energy} />}
        {task.deadline && <DueChip deadlineIso={task.deadline} />}
        <RewardBadges rewards={task.rewards} />
      </div>
      <button
        onClick={() => completeTask.mutate(task.id, { onSuccess: () => notify(task.title, task.rewards) })}
        disabled={completeTask.isPending}
        title="Finish"
        aria-label="Finish"
        className="px-1.5 py-1 border border-[var(--c-success)]/40 bg-[var(--c-success)]/10 text-[var(--c-success)] hover:bg-[var(--c-success)]/20 disabled:opacity-50 disabled:cursor-not-allowed shrink-0"
      >
        {completeTask.isPending ? "…" : <CheckIcon className="w-4 h-4" />}
      </button>
    </div>
  )
}

export function NowTasks() {
  const { data, error } = useActiveActionables()
  const { data: timeEvents, error: timeEventsError } = useTimeEvents()

  const tasks = sortByTimeline((data?.tasks ?? []).filter(t => t.status === "active" && isNow(t.startTime, t.endTime)))
  const events = (timeEvents ?? [])
    .filter((e) => isNow(e.startTime, e.endTime))
    .sort((a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime())

  if (error || timeEventsError) return <div className="text-[var(--c-danger)] text-sm">Error loading now tasks!</div>
  if (tasks.length === 0 && events.length === 0) return null

  const header = events.length === 0 ? "Now" : events.length === 1 ? `Now: ${events[0].title}` : "Now: Multiple events"

  return (
    <details className="hud-panel hud-frame hud-clip group" open>
      <summary className="hud-panel-header justify-between cursor-pointer list-none [&::-webkit-details-marker]:hidden">
        <span className="truncate">{header}</span>
        <span className="text-xs normal-case tracking-normal transition-transform group-open:rotate-90 shrink-0">▶</span>
      </summary>
      <div className="flex flex-col gap-2 p-3">
        {events.map((e) => <NowEventLine key={e.id} event={e} />)}
        {tasks.map((t) => <NowTaskLine key={t.id} task={t} />)}
      </div>
    </details>
  )
}
