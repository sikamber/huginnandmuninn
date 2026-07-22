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

const BUTTON_BASE = "px-1.5 py-1 rounded border disabled:opacity-50 disabled:cursor-not-allowed";

const BUTTON_VARIANT = {
  default: "border-blue-300 bg-blue-100 text-blue-800 hover:bg-blue-200",
  success: "border-green-300 bg-green-100 text-green-800 hover:bg-green-200",
  muted: "border-gray-500 bg-gray-700 text-gray-200 hover:bg-gray-600",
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

export function ActionableLeafRow({ title, threatLevel, energy, deadline, startTime, rewards, buttons, dimmed }: {
  title: string;
  threatLevel?: LevelType;
  energy?: LevelType;
  deadline?: string;
  startTime?: string;
  rewards?: Reward[];
  buttons: RowButton[];
  dimmed?: boolean;
}) {
  return (
    <div className="flex items-center justify-between gap-4 py-1" style={{ opacity: dimmed ? 0.5 : 1 }}>
      <div className="flex items-center gap-2 min-w-0">
        <span className="truncate text-sm">{title}</span>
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
      className="flex items-center justify-between gap-4 py-1.5 border-b border-gray-700"
      style={{ paddingLeft: indent * 0.75 + "rem", opacity: dimmed ? 0.5 : 1 }}
    >
      <div className="flex items-center gap-2 min-w-0">
        <span className="truncate font-bold text-sm">{title}</span>
        <Chips threatLevel={threatLevel} energy={energy} deadline={deadline} startTime={startTime} rewards={rewards} />
      </div>
      <div className="flex items-center gap-2 shrink-0">
        {buttons.map((b) => <ActionButton key={b.label} {...b} />)}
      </div>
    </div>
  );
}
