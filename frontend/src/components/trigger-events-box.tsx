import { useActiveTriggerEvents } from "../queries/trigger-events"
import { useFireTriggerEvent } from "../mutations/trigger-events"
import { useRewardToast } from "./reward-toast"
import { BoltIcon } from "@heroicons/react/24/outline"

function TriggerEventLine({ id, title }: { id: string; title: string }) {
  const fire = useFireTriggerEvent()
  const { notify } = useRewardToast()

  return (
    <div className="flex items-center justify-between gap-4 py-1">
      <span className="truncate text-sm text-[var(--c-text-primary)]">{title}</span>
      <button
        onClick={() => fire.mutate(id, { onSuccess: (rewards) => notify(title, rewards) })}
        disabled={fire.isPending}
        title="Trigger"
        aria-label="Trigger"
        className="px-1.5 py-1 border border-[var(--c-accent)]/40 bg-[var(--c-accent)]/10 text-[var(--c-accent)] hover:bg-[var(--c-accent)]/20 disabled:opacity-50 disabled:cursor-not-allowed shrink-0"
      >
        {fire.isPending ? "…" : <BoltIcon className="w-4 h-4" />}
      </button>
    </div>
  )
}

export function TriggerEventsBox() {
  const { data, error } = useActiveTriggerEvents()

  if (error) return <div className="text-[var(--c-danger)] text-sm">Error loading trigger events!</div>
  if (!data || data.length === 0) return null

  return (
    <details className="hud-panel hud-frame hud-clip group">
      <summary className="hud-panel-header justify-between cursor-pointer list-none [&::-webkit-details-marker]:hidden">
        <span>Trigger Events</span>
        <span className="text-xs normal-case tracking-normal transition-transform group-open:rotate-90">▶</span>
      </summary>
      <div className="flex flex-col gap-2 p-3">
        {data.map((e) => <TriggerEventLine key={e.id} id={e.id} title={e.title} />)}
      </div>
    </details>
  )
}
