import { useMutation, useQueryClient } from "@tanstack/react-query"
import { XMarkIcon } from "@heroicons/react/24/outline"
import { BaseButton, SidebarButton, SmallButton } from "./button"
import type { Variant } from "./button"
import { MODES } from "../App"


const ENERGY_LEVELS = ["low", "medium", "high"] as const


export type Mode = typeof MODES[number]["id"]
export type Energy = typeof ENERGY_LEVELS[number]

function AiReviewButton() {
  const queryClient = useQueryClient()
  const mutation = useMutation({
    mutationFn: async () => {
      const res = await fetch("/jobs/ai-review", { method: "POST" })
      if (!res.ok) throw new Error("Request failed")
      return res
    },
    // /jobs/ai-review runs the whole time_engine check, not just the AI
    // review handler — it can also regenerate recurring tasks/time events,
    // apply resource decay, and post GM notes, so a narrow invalidateAll()
    // (actionables + gamification only) would leave the review queue and
    // schedule stale. Blanket-invalidate rather than tracking every handler.
    onSuccess: () => queryClient.invalidateQueries(),
    onSettled: () => {
      setTimeout(() => mutation.reset(), 3000)
    }
  })

  const label = { idle: "AI Review", pending: "Running…", success: "Done", error: "Error" }[mutation.status];

  const variant: Variant = ({ success: "success", error: "danger", idle: "default", pending: "passive" } as const)[mutation.status]

  return (
    <BaseButton onClick={() => mutation.mutate()} alignment="center" label={label} variant={variant} bold={true} />
  )
}

export default function Sidebar({ mode, onModeChange, energy, onToggleEnergy, open, onClose }: {
  mode: Mode
  onModeChange: (mode: Mode) => void
  energy: Energy
  onToggleEnergy: (e: Energy) => void
  open: boolean
  onClose: () => void
}) {
  function selectMode(m: Mode) {
    onModeChange(m)
    onClose()
  }

  return (
    <>
      {open && (
        <div
          className="fixed inset-0 z-30 bg-black/70 backdrop-blur-[1px] lg:hidden"
          onClick={onClose}
        />
      )}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-64 transform transition-transform duration-200 ease-out
          lg:sticky lg:top-0 lg:h-screen lg:z-auto lg:w-56 lg:translate-x-0 lg:transition-none
          ${open ? "translate-x-0" : "-translate-x-full"}
          shrink-0 bg-[var(--c-bg-panel)] border-r border-[var(--c-border)] p-4 flex flex-col gap-1 overflow-y-auto`}
      >
        <div className="flex items-center justify-between mb-4">
          <h1 className="font-mono text-base font-bold tracking-[0.15em] text-[var(--c-accent)]">MUNINN</h1>
          <button
            onClick={onClose}
            className="lg:hidden p-1 text-slate-400 hover:text-slate-100"
            aria-label="Close menu"
          >
            <XMarkIcon className="w-5 h-5" />
          </button>
        </div>
        {MODES.map((m) => (
          <SidebarButton
            key={m.id}
            onClick={() => selectMode(m.id)}
            isActive={mode === m.id}
            label={m.label} />
        ))}

        <div className="mt-auto flex flex-col gap-2 pt-4 border-t border-[var(--c-border)]">
          <div className="w-full text-center font-mono text-[0.65rem] uppercase tracking-[0.15em] text-[var(--c-text-muted)]">Energy</div>
          <div className="flex gap-1 items-center">
            {ENERGY_LEVELS.map((e) => (
              <SmallButton
                key={e}
                onClick={() => onToggleEnergy(e)}
                isActive={energy === e}
                label={e}
              />
            ))}
          </div>
          <AiReviewButton />
        </div>
      </aside>
    </>
  )
}
