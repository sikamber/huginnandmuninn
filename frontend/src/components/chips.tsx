import { isFuture } from "../start-time"

const CHIP_BASE = "text-xs px-1.5 py-0.5 rounded ml-1 border";

const CHIP_VARIANT = {
  danger: "bg-red-100 text-red-800 border-red-300",
  success: "bg-green-100 text-green-800 border-green-300",
  warn: "bg-amber-100 text-amber-800 border-amber-300",
  neutral: "bg-gray-100 text-gray-700 border-gray-300",
} as const;

export function ThreatChip({ level }: { level: string }) {
  if (level === "high") return (
    <span className={`${CHIP_BASE} ${CHIP_VARIANT.danger}`}>
      {level}
    </span>
  );
  if (level === "low") return (
    <span className={`${CHIP_BASE} ${CHIP_VARIANT.success}`}>
      {level}
    </span>
  );
  return null;
}

const BATTERY_LEVEL = {
  low: { fill: 1, border: "border-blue-500", fillColor: "bg-blue-500" },
  medium: { fill: 2, border: "border-amber-500", fillColor: "bg-amber-500" },
  high: { fill: 3, border: "border-red-500", fillColor: "bg-red-500" },
} as const;
const BATTERY_DEFAULT = { fill: 0, border: "border-gray-400", fillColor: "bg-gray-400" };

export function BatteryChip({ level }: { level: string }) {
  const { fill, border, fillColor } = BATTERY_LEVEL[level as keyof typeof BATTERY_LEVEL] ?? BATTERY_DEFAULT;
  return (
    <span className="inline-flex items-center ml-1.5 align-middle">
      <span className={`inline-flex items-center rounded-sm px-1 py-0.5 gap-0.5 border ${border}`}>
        {[1, 2, 3].map(i => (
          <span key={i} className={`w-1 h-2 rounded-xs border ${border} ${i <= fill ? fillColor : ""}`} />
        ))}
      </span>
      <span className={`w-0.5 h-1.5 rounded-r-xs ${fillColor}`} />
    </span>
  );
}

function daysUntilDeadline(deadlineIso: string): number {
  const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const today = startOfDay(new Date());
  const deadlineDay = startOfDay(new Date(deadlineIso));
  return Math.round((deadlineDay.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
}

export function DueChip({ deadlineIso }: { deadlineIso: string }) {
  const days = daysUntilDeadline(deadlineIso);
  const label = days < 0 ? `${Math.abs(days)}d overdue` : days === 0 ? "today" : `${days}d`;
  const variant = days <= 0 ? "danger" : days <= 3 ? "warn" : "neutral";
  return (
    <span className={`${CHIP_BASE} ${CHIP_VARIANT[variant]}`}>
      {label}
    </span>
  );
}

function daysUntilStart(startIso: string): number {
  const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const today = startOfDay(new Date());
  const startDay = startOfDay(new Date(startIso));
  return Math.round((startDay.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
}

// Only ever rendered for a start_time still in the future — items that have
// already started don't need a "starts..." tag.
export function StartChip({ startTimeIso }: { startTimeIso: string }) {
  if (!isFuture(startTimeIso)) return null;
  const days = daysUntilStart(startTimeIso);
  const label = days <= 0 ? "starts later today" : days === 1 ? "starts tomorrow" : `starts in ${days}d`;
  return (
    <span className={`${CHIP_BASE} ${CHIP_VARIANT.neutral}`}>
      {label}
    </span>
  );
}
