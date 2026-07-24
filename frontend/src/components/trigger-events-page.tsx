import { useState } from "react"
import { useAllTriggerEvents } from "../queries/trigger-events"
import type { TriggerEvent } from "../queries/trigger-events"
import { TriggerEventEditModal } from "./trigger-event-edit-modal"
import { PencilSquareIcon, PlusIcon } from "@heroicons/react/24/outline"

function TriggerEventRow({ event, onEdit }: { event: TriggerEvent; onEdit: () => void }) {
  return (
    <div className="flex items-center justify-between gap-4 py-1.5 border-b border-[var(--c-border)]" style={{ opacity: event.archived ? 0.5 : 1 }}>
      <div className="flex items-center gap-2 min-w-0">
        <span className="truncate text-sm text-[var(--c-text-primary)]">{event.title}</span>
        {!event.active && (
          <span className="font-mono text-[0.65rem] uppercase tracking-wide px-1.5 py-0.5 border border-[var(--c-border)] text-[var(--c-text-dim)]">inactive</span>
        )}
        {event.archived && (
          <span className="font-mono text-[0.65rem] uppercase tracking-wide px-1.5 py-0.5 border border-[var(--c-border)] text-[var(--c-text-dim)]">archived</span>
        )}
      </div>
      <button
        onClick={onEdit}
        title="Edit"
        aria-label="Edit"
        className="px-1.5 py-1 border border-[var(--c-border)] bg-[var(--c-bg-muted)] text-[var(--c-text-secondary)] hover:bg-[var(--c-bg-panel-raised)] shrink-0"
      >
        <PencilSquareIcon className="w-4 h-4" />
      </button>
    </div>
  )
}

export function TriggerEventsPage() {
  const { data, error } = useAllTriggerEvents()
  const [editing, setEditing] = useState<TriggerEvent | null | "new">(null)

  if (error) return <div className="text-[var(--c-danger)] text-sm">Error loading trigger events!</div>
  if (!data) return <div className="text-[var(--c-text-dim)]">Loading…</div>

  return (
    <div>
      <button
        onClick={() => setEditing("new")}
        className="mb-3 flex items-center gap-1.5 font-mono text-xs uppercase tracking-wider px-3 py-1.5 bg-[var(--c-accent)] text-[var(--c-accent-text)] font-bold hover:bg-[var(--c-accent-hover)]"
      >
        <PlusIcon className="w-4 h-4" /> New trigger event
      </button>

      {data.length === 0
        ? <div className="text-[var(--c-text-dim)] text-sm">No trigger events yet.</div>
        : data.map((e) => <TriggerEventRow key={e.id} event={e} onEdit={() => setEditing(e)} />)}

      {editing && (
        <TriggerEventEditModal
          target={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  )
}
