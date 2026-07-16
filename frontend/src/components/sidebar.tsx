import { useMutation } from "@tanstack/react-query"
import { BaseButton, SidebarButton, SmallButton } from "./button"
import type { Variant } from "./button"

const MODES = [
  { id: "inbox", label: "Inbox" },
  { id: "review", label: "Review" },
  { id: "quests", label: "Quests" },
  { id: "dashboard", label: "Dashboard" },
  { id: "progress", label: "Progress" },
  { id: "ai_calls", label: "AI" }
] as const

const ENERGY_LEVELS = ["low", "medium", "high"] as const


export type Mode = typeof MODES[number]["id"]
export type Energy = typeof ENERGY_LEVELS[number]

function AiReviewButton() {
  const mutation = useMutation({
    mutationFn: async () => {
      const res = await fetch("/jobs/ai-review", { method: "POST" })
      if (!res.ok) throw new Error("Request failed")
      return res
    },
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

export default function Sidebar({ mode, onModeChange, energy, onToggleEnergy }: {
  mode: Mode
  onModeChange: (mode: Mode) => void
  energy: Energy
  onToggleEnergy: (e: Energy) => void
}) {
  return (
    <aside className="w-56 shrink-0 bg-gray-950 p-4 flex flex-col gap-1">
      <h1 className="text-lg font-bold mb-4">Muninn</h1>
      {MODES.map((m) => (
        <SidebarButton
          key={m.id}
          onClick={() => onModeChange(m.id)}
          isActive={mode === m.id}
          label={m.label} />
      ))}

      <div className="mt-auto flex flex-col gap-2 pt-4">
        <div className="w-full text-center text-sm font-bold">Energy:</div>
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
  )
}
