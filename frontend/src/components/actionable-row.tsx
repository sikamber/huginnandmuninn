import type { ComponentType } from "react";
import type { LevelType, Reward } from "../queries/actionables";
import { ThreatChip, BatteryChip, DueChip, StartChip } from "./chips";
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

function Chips({ threatLevel, energy, deadline, startTime, rewards }: { threatLevel?: LevelType; energy?: LevelType; deadline?: string; startTime?: string; rewards?: Reward[] }) {
  return (
    <>
      {threatLevel && <ThreatChip level={threatLevel} />}
      {energy && <BatteryChip level={energy} />}
      {deadline && <DueChip deadlineIso={deadline} />}
      {startTime && <StartChip startTimeIso={startTime} />}
      <RewardBadges rewards={rewards} />
    </>
  );
}

export function ActionableLeafRow({ title, threatLevel, energy, deadline, startTime, rewards, buttons, dimmed, strikethrough }: {
  title: string;
  threatLevel?: LevelType;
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
      <div className="flex items-center gap-2 min-w-0">
        <span className={`truncate text-sm text-[var(--c-text-primary)] ${strikethrough ? "line-through" : ""}`}>{title}</span>
        <Chips threatLevel={threatLevel} energy={energy} deadline={deadline} startTime={startTime} rewards={rewards} />
      </div>
      <div className="flex items-center gap-2 shrink-0">
        {buttons.map((b) => <ActionButton key={b.label} {...b} />)}
      </div>
    </div>
  );
}

export function ActionableGroupHeader({ title, threatLevel, energy, deadline, startTime, rewards, buttons, dimmed, indent = 0 }: {
  title: string;
  threatLevel?: LevelType;
  energy?: LevelType;
  deadline?: string;
  startTime?: string;
  rewards?: Reward[];
  buttons: RowButton[];
  dimmed?: boolean;
  indent?: number;
}) {
  return (
    <div
      className="flex items-center justify-between gap-4 py-1.5 border-b border-[var(--c-border)] flex-wrap sm:flex-nowrap"
      style={{ paddingLeft: indent * 0.75 + "rem", opacity: dimmed ? 0.5 : 1 }}
    >
      <div className="flex items-center gap-2 min-w-0">
        <span className="truncate font-mono font-bold text-sm text-[var(--c-text-primary)] tracking-wide">{title}</span>
        <Chips threatLevel={threatLevel} energy={energy} deadline={deadline} startTime={startTime} rewards={rewards} />
      </div>
      <div className="flex items-center gap-2 shrink-0">
        {buttons.map((b) => <ActionButton key={b.label} {...b} />)}
      </div>
    </div>
  );
}
