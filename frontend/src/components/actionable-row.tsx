import type { ComponentType } from "react";
import type { LevelType, Reward } from "../queries/actionables";
import { BatteryChip, DueChip, StartChip } from "./chips";
import { RewardBadges } from "./reward-badges";

export type RowButton = {
  label: string;
  onClick: () => void;
  pending?: boolean;
  variant?: "default" | "success" | "muted";
  icon?: ComponentType<{ className?: string }>;
};

const BUTTON_BASE = "px-1.5 py-1 border disabled:opacity-50 disabled:cursor-not-allowed transition-colors";

const BUTTON_VARIANT = {
  default: "border-[var(--c-accent)]/40 bg-[var(--c-accent)]/10 text-[var(--c-accent)] hover:bg-[var(--c-accent)]/20",
  success: "border-[var(--c-success)]/40 bg-[var(--c-success)]/10 text-[var(--c-success)] hover:bg-[var(--c-success)]/20",
  muted: "border-[var(--c-border)] bg-[var(--c-bg-muted)] text-[var(--c-text-secondary)] hover:bg-[var(--c-bg-panel-raised)]",
} as const;

function ActionButton({ label, onClick, pending, variant = "default", icon: Icon }: RowButton) {
  return (
    <button
      onClick={onClick}
      disabled={pending}
      title={label}
      aria-label={label}
      className={`${BUTTON_BASE} ${BUTTON_VARIANT[variant]} ${Icon ? "" : "text-xs"}`}
    >
      {pending ? "…" : Icon ? <Icon className="w-4 h-4" /> : label}
    </button>
  );
}

function Chips({ energy, deadline, startTime, rewards }: { energy?: LevelType; deadline?: string; startTime?: string; rewards?: Reward[] }) {
  return (
    <>
      {energy && <BatteryChip level={energy} />}
      {deadline && <DueChip deadlineIso={deadline} />}
      {startTime && <StartChip startTimeIso={startTime} />}
      <RewardBadges rewards={rewards} />
    </>
  );
}

export function ActionableLeafRow({ title, energy, deadline, startTime, rewards, buttons, dimmed, strikethrough }: {
  title: string;
  energy?: LevelType;
  deadline?: string;
  startTime?: string;
  rewards?: Reward[];
  buttons: RowButton[];
  dimmed?: boolean;
  strikethrough?: boolean;
}) {
  return (
    <div className="flex items-center justify-between gap-4 py-1.5 flex-wrap sm:flex-nowrap" style={{ opacity: dimmed ? 0.5 : 1 }}>
      <div className="flex items-center gap-2 flex-1 min-w-0">
        <span className={`truncate text-sm text-[var(--c-text-primary)] ${strikethrough ? "line-through" : ""}`}>{title}</span>
        <Chips energy={energy} deadline={deadline} startTime={startTime} rewards={rewards} />
      </div>
      <div className="flex items-center gap-2 shrink-0">
        {buttons.map((b) => <ActionButton key={b.label} {...b} />)}
      </div>
    </div>
  );
}

// Quest headers signal threat via a mild tint on the title text rather than
// a chip — a threat chip sat right above a task's (often also red/amber)
// deadline chip and the two blended together at a glance. All three levels
// get a tint (an untinted "medium" used to read as more prominent than a
// colored "low", since color alone draws the eye regardless of hue) at the
// same blend strength, via --c-threat-* in index.css, which mix the status
// hue into --c-text-primary rather than fading it toward transparent — a
// hint of color at normal reading brightness, not a saturated chip color.
function threatTitleClass(threatLevel: LevelType | undefined): string {
  if (threatLevel === "high") return "text-[var(--c-threat-high)]";
  if (threatLevel === "medium") return "text-[var(--c-threat-medium)]";
  if (threatLevel === "low") return "text-[var(--c-threat-low)]";
  return "text-[var(--c-text-primary)]";
}

export function ActionableGroupHeader({ title, threatLevel, energy, deadline, startTime, rewards, buttons, dimmed, indent = 0, tier = "quest" }: {
  title: string;
  threatLevel?: LevelType;
  energy?: LevelType;
  deadline?: string;
  startTime?: string;
  rewards?: Reward[];
  buttons: RowButton[];
  dimmed?: boolean;
  indent?: number;
  /** "line" gives questlines the same accent chrome as other section headers (e.g. Tracked, Resources), so they read as a tier above quests rather than an equally-weighted peer. */
  tier?: "line" | "quest";
}) {
  const isLine = tier === "line";
  return (
    <div
      className={`flex items-center justify-between gap-4 py-1.5 border-b flex-wrap sm:flex-nowrap ${
        isLine
          ? "border-[var(--c-accent)]/35 bg-gradient-to-r from-[var(--c-accent-glow-soft)] to-transparent"
          : "border-[var(--c-border)]"
      }`}
      style={{ paddingLeft: indent * 0.75 + (isLine ? 0.5 : 0) + "rem", paddingRight: isLine ? "0.5rem" : undefined, opacity: dimmed ? 0.5 : 1 }}
    >
      <div className="flex items-center gap-2 flex-1 min-w-0">
        <span
          className={`truncate font-mono font-bold text-sm tracking-wide ${
            isLine ? "text-[var(--c-accent)] uppercase tracking-[0.1em]" : threatTitleClass(threatLevel)
          }`}
        >
          {title}
        </span>
        <Chips energy={energy} deadline={deadline} startTime={startTime} rewards={rewards} />
      </div>
      <div className="flex items-center gap-2 shrink-0">
        {buttons.map((b) => <ActionButton key={b.label} {...b} />)}
      </div>
    </div>
  );
}
