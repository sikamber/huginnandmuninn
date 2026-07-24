import { useState } from "react"
import type { TriggerEvent } from "../queries/trigger-events"
import { useTriggerEventRewards } from "../queries/trigger-events"
import type { Reward } from "../queries/actionables"
import { useCreateTriggerEvent, useUpdateTriggerEvent, useSetTriggerEventRewards, type TriggerRewardInput } from "../mutations/trigger-events"
import { useGamifications } from "../queries/gamifications"
import { Modal } from "./modal"
import { TrashIcon, PlusIcon } from "@heroicons/react/24/outline"

type RewardRow = { kind: "skill" | "resource"; targetId: string; amount: string }

function onMutationError(err: Error) {
  alert(`Request failed: ${err.message}`)
}

const inputCls = "w-full text-sm px-2 py-1 border border-[var(--c-input-border)] bg-[var(--c-input-bg)] text-[var(--c-text-primary)] hud-glow-focus"
const labelCls = "block font-mono text-xs uppercase tracking-wide text-[var(--c-text-muted)] mb-0.5 mt-2"

function toRows(rewards: Reward[]): RewardRow[] {
  return rewards.map((r) => ({
    kind: r.skillId ? "skill" : "resource",
    targetId: r.skillId ?? r.resourceId ?? "",
    amount: String(r.amount),
  }))
}

// Outer component just waits for existing rewards (if any) to load, so the
// form below can initialize its row state once, from the right data, without
// a setState-in-effect sync.
export function TriggerEventEditModal({ target, onClose }: {
  target: TriggerEvent | null; // null = creating a new one
  onClose: () => void;
}) {
  const { data: existingRewards } = useTriggerEventRewards(target?.id ?? "")

  if (target && existingRewards === undefined) {
    return (
      <Modal onClose={onClose}>
        <div className="text-sm text-[var(--c-text-dim)] p-2">Loading…</div>
      </Modal>
    )
  }

  return (
    <TriggerEventEditForm
      target={target}
      initialRewards={existingRewards ?? []}
      onClose={onClose}
    />
  )
}

function TriggerEventEditForm({ target, initialRewards, onClose }: {
  target: TriggerEvent | null;
  initialRewards: Reward[];
  onClose: () => void;
}) {
  const isNew = target === null
  const [title, setTitle] = useState(target?.title ?? "")
  const [text, setText] = useState(target?.text ?? "")
  const [active, setActive] = useState(target?.active ?? true)
  const [archived, setArchived] = useState(target?.archived ?? false)
  const [rows, setRows] = useState<RewardRow[]>(() => toRows(initialRewards))

  const { data: gamification } = useGamifications()

  const createTriggerEvent = useCreateTriggerEvent()
  const updateTriggerEvent = useUpdateTriggerEvent()
  const setRewards = useSetTriggerEventRewards()
  const pending = createTriggerEvent.isPending || updateTriggerEvent.isPending || setRewards.isPending

  const skillOptions = [
    ...(gamification?.skillTrees.flatMap((t) => t.skills) ?? []),
    ...(gamification?.orphanSkills ?? []),
  ]
  const resourceOptions = gamification?.resources ?? []

  function updateRow(index: number, patch: Partial<RewardRow>) {
    setRows((rs) => rs.map((r, i) => (i === index ? { ...r, ...patch } : r)))
  }

  function addRow() {
    setRows((rs) => [...rs, { kind: "skill", targetId: "", amount: "" }])
  }

  function removeRow(index: number) {
    setRows((rs) => rs.filter((_, i) => i !== index))
  }

  async function save() {
    if (!title.trim()) return
    try {
      let id = target?.id
      if (isNew) {
        const created = await createTriggerEvent.mutateAsync({ title: title.trim(), text, active })
        id = created.id
      } else {
        await updateTriggerEvent.mutateAsync({ id: target.id, title: title.trim(), text, active, archived })
      }
      const rewards: TriggerRewardInput[] = rows
        .filter((r) => r.targetId && r.amount !== "" && !Number.isNaN(Number(r.amount)) && Number(r.amount) !== 0)
        .map((r) => ({
          skillId: r.kind === "skill" ? r.targetId : undefined,
          resourceId: r.kind === "resource" ? r.targetId : undefined,
          amount: Number(r.amount),
        }))
      if (id) await setRewards.mutateAsync({ triggerEventId: id, rewards })
      onClose()
    } catch (err) {
      onMutationError(err as Error)
    }
  }

  return (
    <Modal onClose={onClose}>
      <div className="font-mono font-bold text-sm mb-2 uppercase tracking-wide text-[var(--c-accent)]">
        {isNew ? "New trigger event" : "Edit trigger event"}
      </div>

      <label className={labelCls}>Title</label>
      <input className={inputCls} value={title} onChange={(e) => setTitle(e.target.value)} />

      <label className={labelCls}>Text</label>
      <textarea className={inputCls} rows={3} value={text} onChange={(e) => setText(e.target.value)} />

      <label className="flex items-center gap-2 mt-3">
        <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />
        <span className="font-mono text-xs uppercase tracking-wide text-[var(--c-text-muted)]">
          Active (shown in the sidebar box, can be fired)
        </span>
      </label>

      {!isNew && (
        <label className="flex items-center gap-2 mt-2">
          <input type="checkbox" checked={archived} onChange={(e) => setArchived(e.target.checked)} />
          <span className="font-mono text-xs uppercase tracking-wide text-[var(--c-text-muted)]">
            Archived (hidden from lists)
          </span>
        </label>
      )}

      <div className={labelCls}>Rewards (applied each time this fires)</div>
      <div className="flex flex-col gap-2">
        {rows.map((row, i) => (
          <div key={i} className="flex items-center gap-1.5">
            <select
              className={inputCls}
              value={row.kind}
              onChange={(e) => updateRow(i, { kind: e.target.value as RewardRow["kind"], targetId: "" })}
              style={{ maxWidth: "6rem" }}
            >
              <option value="skill">Skill XP</option>
              <option value="resource">Resource</option>
            </select>
            <select
              className={inputCls}
              value={row.targetId}
              onChange={(e) => updateRow(i, { targetId: e.target.value })}
            >
              <option value="">Select…</option>
              {(row.kind === "skill" ? skillOptions : resourceOptions).map((o) => (
                <option key={o.id} value={o.id}>{o.title}</option>
              ))}
            </select>
            <input
              className={inputCls}
              style={{ maxWidth: "5rem" }}
              type="number"
              value={row.amount}
              onChange={(e) => updateRow(i, { amount: e.target.value })}
              placeholder="amount"
            />
            <button
              onClick={() => removeRow(i)}
              title="Remove"
              aria-label="Remove"
              className="p-1 text-[var(--c-danger)] hover:opacity-70 shrink-0"
            >
              <TrashIcon className="w-4 h-4" />
            </button>
          </div>
        ))}
        <button
          onClick={addRow}
          className="self-start flex items-center gap-1 font-mono text-xs uppercase tracking-wide px-2 py-1 border border-[var(--c-border)] text-[var(--c-text-secondary)] hover:bg-[var(--c-bg-panel-raised)]"
        >
          <PlusIcon className="w-3.5 h-3.5" /> Add reward
        </button>
      </div>

      <div className="flex justify-end gap-2 mt-4">
        <button
          onClick={onClose}
          className="font-mono text-xs uppercase tracking-wider px-3 py-1.5 border border-[var(--c-border)] bg-[var(--c-bg-muted)] text-[var(--c-text-secondary)] hover:bg-[var(--c-bg-panel-raised)]"
        >
          Cancel
        </button>
        <button
          onClick={save}
          disabled={pending}
          className="font-mono text-xs uppercase tracking-wider px-3 py-1.5 bg-[var(--c-accent)] text-[var(--c-accent-text)] font-bold hover:bg-[var(--c-accent-hover)] disabled:opacity-50"
        >
          {pending ? "Saving…" : "Save"}
        </button>
      </div>
    </Modal>
  )
}
