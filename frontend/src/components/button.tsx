
const VARIANT_CLASSES = {
  default: "text-slate-300 bg-white/[0.02] border border-transparent hover:border-[var(--c-border-strong)] hover:bg-white/[0.04] hover:text-slate-100",
  active: "bg-[var(--c-accent-glow-soft)] text-[var(--c-accent)] border border-[var(--c-accent)]/50 shadow-[0_0_12px_var(--c-accent-glow-soft)]",
  passive: "text-slate-400 bg-[var(--c-bg-muted)] border border-[var(--c-border)]",
  success: "bg-[var(--c-success)]/15 text-[var(--c-success)] border border-[var(--c-success)]/50",
  danger: "bg-[var(--c-danger)]/15 text-[var(--c-danger)] border border-[var(--c-danger)]/50",
} as const

export type Variant = keyof typeof VARIANT_CLASSES


export function BaseButton({ onClick, variant = "default", label, alignment = "center", padding = "px-3 py-1", bold = false }: {
  onClick: () => void
  variant?: Variant
  label: string
  alignment?: string
  padding?: string
  bold?: boolean
}) {

  return (
    <button
      onClick={onClick}
      className={`w-full text-${alignment} ${padding} font-mono text-xs uppercase tracking-wider transition-colors ${VARIANT_CLASSES[variant]}${bold ? " font-bold" : ""}`}>
      {label}
    </button>
  )

}
export function SidebarButton({ onClick, isActive, label }: {
  onClick: () => void
  isActive: boolean
  label: string
}) {
  return <BaseButton onClick={onClick} variant={isActive ? "active" : "default"} label={label} padding="px-3 py-2" alignment="left" />;
}

export function SmallButton({ onClick, isActive, label }: {
  onClick: () => void
  isActive: boolean
  label: string
}) {
  return <BaseButton onClick={onClick} variant={isActive ? "active" : "default"} label={label} padding="px-1 py-1" alignment="center" />;
}
