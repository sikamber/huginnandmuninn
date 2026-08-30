import { useEffect, useState } from "react"
import { useGamifications, type LevelKind, type PendingLevelUp } from "../queries/gamifications"
import { useAcknowledgeLevelUps } from "../mutations/gamifications"
import { XpBar } from "./level-ui"

const KIND_LABEL: Record<LevelKind, string> = {
  skill: "Skill",
  skill_tree: "Skill Tree",
  class: "Class",
}

/** Level-ups arrive as pending entries on the gamification query, so anything
 *  that already invalidates gamification data (finishing a task, running the
 *  nightly job, reloading the page) surfaces them without extra wiring — and a
 *  level earned overnight still celebrates the next time the app is opened.
 *
 *  How loudly depends on the tier. A tree takes ten times a skill's XP and a
 *  class ten times a tree's, so a skill gets a card that fades itself out while
 *  a class stops everything and waits to be acknowledged. */

type Tier = {
  /** Dim and block the page behind the celebration. */
  backdrop: boolean
  panel: string
  levelText: string
  /** Milliseconds until it dismisses itself, or null to wait for a click. */
  autoDismissMs: number | null
}

const TIERS: Record<LevelKind, Tier> = {
  skill: {
    backdrop: false,
    panel: "max-w-xs",
    levelText: "text-2xl",
    autoDismissMs: 4500,
  },
  skill_tree: {
    backdrop: true,
    panel: "max-w-sm",
    levelText: "text-4xl",
    autoDismissMs: null,
  },
  class: {
    backdrop: true,
    panel: "max-w-md",
    levelText: "text-6xl",
    autoDismissMs: null,
  },
}

function entryKey(entry: PendingLevelUp): string {
  return `${entry.kind}:${entry.id}:${entry.toLevel}`
}

function Celebration({
  entry,
  onDismiss,
}: {
  entry: PendingLevelUp
  onDismiss: () => void
}) {
  const tier = TIERS[entry.kind]
  // Start empty, then fill on the next frame so the bar's width transition
  // actually runs instead of painting full immediately.
  const [filled, setFilled] = useState(false)

  useEffect(() => {
    const fill = setTimeout(() => setFilled(true), 80)
    const auto =
      tier.autoDismissMs === null
        ? undefined
        : setTimeout(onDismiss, tier.autoDismissMs)
    return () => {
      clearTimeout(fill)
      if (auto) clearTimeout(auto)
    }
    // Remount per entry (keyed by the caller), so this runs once per celebration.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const panel = (
    <div
      className={`level-up-enter hud-panel hud-frame hud-clip w-full ${tier.panel}
        border-[var(--c-accent)]/50 shadow-[0_0_40px_var(--c-accent-glow)] pointer-events-auto`}
      role="status"
    >
      <div className="hud-panel-header hud-sweep justify-between">
        <span>Level Up</span>
        <span className="tracking-normal normal-case text-[var(--c-text-muted)]">
          {KIND_LABEL[entry.kind]}
        </span>
      </div>

      <div className="p-4 flex flex-col gap-3 text-center">
        <div className="font-mono text-sm tracking-[0.1em] uppercase text-[var(--c-text-primary)] truncate">
          {entry.title}
        </div>

        <div className="flex items-baseline justify-center gap-3 font-mono font-bold">
          <span className="text-lg text-[var(--c-text-dim)] line-through">
            LV {entry.fromLevel}
          </span>
          <span className={`${tier.levelText} text-[var(--c-accent)] level-up-glow`}>
            LV {entry.toLevel}
          </span>
        </div>

        <XpBar into={1} next={1} full={filled} height={entry.kind === "class" ? 10 : 6} />

        {tier.autoDismissMs === null && (
          <button
            onClick={onDismiss}
            className="hud-label mt-1 self-center px-4 py-1.5 text-xs font-bold cursor-pointer
              bg-[var(--c-accent)] text-[var(--c-accent-text)] border-none"
          >
            Continue
          </button>
        )}
      </div>
    </div>
  )

  if (!tier.backdrop) {
    return (
      <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 w-full px-4 flex justify-center pointer-events-none">
        {panel}
      </div>
    )
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-[2px]"
      onClick={onDismiss}
    >
      {panel}
    </div>
  )
}

export function LevelUpCelebration() {
  const { data } = useGamifications()
  const acknowledge = useAcknowledgeLevelUps()
  // Hide a celebration the moment it's dismissed rather than waiting for the
  // acknowledge round-trip to drop it from the query, which would flash it
  // back up in between.
  const [dismissed, setDismissed] = useState<Set<string>>(new Set())

  const pending = data?.pendingLevelUps ?? []
  const current = pending.find((entry) => !dismissed.has(entryKey(entry)))

  function dismiss(entry: PendingLevelUp) {
    setDismissed((prev) => new Set(prev).add(entryKey(entry)))
    acknowledge.mutate([{ kind: entry.kind, id: entry.id, level: entry.toLevel }])
  }

  if (!current) return null

  return (
    <Celebration
      key={entryKey(current)}
      entry={current}
      onDismiss={() => dismiss(current)}
    />
  )
}
