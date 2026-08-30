/** Shared level furniture. Extracted so the Character page, the level-up
 *  celebration and anything else showing progress render the same bar. */

export function LevelChip({ level, size = "sm" }: { level: number; size?: "sm" | "lg" }) {
  const scale = size === "lg" ? "text-sm px-2 py-0.5" : "text-[0.7rem] px-1.5 py-0.5"
  return (
    <span
      className={`${scale} font-mono font-bold tracking-[0.05em] ml-1.5 align-middle
        bg-[var(--c-chip-neutral-bg)] text-[var(--c-accent)] border border-[var(--c-chip-neutral-border)]`}
    >
      LV {level}
    </span>
  )
}

export function XpBar({
  into,
  next,
  height = 6,
  full = false,
}: {
  into: number
  next: number
  height?: number
  /** Force the bar to 100% regardless of progress — used by the level-up
   *  celebration to fill the bar before it resets into the new level. */
  full?: boolean
}) {
  const pct = full ? 100 : next > 0 ? Math.min((into / next) * 100, 100) : 0
  return (
    <div className="w-full bg-[var(--c-bg-muted)] overflow-hidden" style={{ height }}>
      <div
        className="h-full bg-[var(--c-accent)] transition-[width] duration-700 ease-out"
        style={{ width: `${pct}%`, boxShadow: "0 0 6px var(--c-accent-glow)" }}
      />
    </div>
  )
}

export function XpCount({ into, next }: { into: number; next: number }) {
  return (
    <span className="text-xs font-mono tabular-nums text-[var(--c-text-muted)] shrink-0">
      {Math.round(into)} / {Math.round(next)} XP
    </span>
  )
}
