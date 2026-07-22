import { useGamifications } from "../queries/gamifications"
import type { Resource } from "../queries/gamifications"

const STATUS_COLOR = {
  good: "#0ca30c",
  warning: "#fab219",
  serious: "#ec835a",
  critical: "#d03b3b",
} as const

function clamp01(n: number): number {
  return Math.min(1, Math.max(0, n))
}

function severityColor(goodness: number): string {
  if (goodness >= 0.75) return STATUS_COLOR.good
  if (goodness >= 0.5) return STATUS_COLOR.warning
  if (goodness >= 0.25) return STATUS_COLOR.serious
  return STATUS_COLOR.critical
}

function resourceBarColor(pct: number, positive: boolean): string {
  return severityColor(positive ? pct : 1 - pct)
}

function fmt(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(1)
}

function Track({ pct, color, height = 6 }: { pct: number; color: string; height?: number }) {
  return (
    <div className="w-full bg-[var(--c-bg-muted)] overflow-hidden" style={{ height }}>
      <div
        className="h-full transition-[width]"
        style={{ width: `${clamp01(pct) * 100}%`, backgroundColor: color, boxShadow: `0 0 6px ${color}` }}
      />
    </div>
  )
}

function ResourceBar({ resource }: { resource: Resource }) {
  const pct = resource.maximum > 0 ? resource.amount / resource.maximum : 0
  const color = resourceBarColor(pct, resource.positive)
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center justify-between gap-2 text-sm">
        <span className="truncate text-[var(--c-text-primary)]">{resource.title}</span>
        <span className="text-xs font-mono text-[var(--c-text-muted)] tabular-nums shrink-0">
          {fmt(resource.amount)} / {fmt(resource.maximum)}
        </span>
      </div>
      <Track pct={pct} color={color} />
    </div>
  )
}

type Totals = { current: number; max: number }

function sumTotals(resources: Resource[]): Totals {
  return resources.reduce(
    (acc, r) => ({ current: acc.current + r.amount, max: acc.max + r.maximum }),
    { current: 0, max: 0 }
  )
}

function ratio(totals: Totals): number {
  return totals.max > 0 ? totals.current / totals.max : 0
}

function GroupSection({ name, resources }: { name: string; resources: Resource[] }) {
  const positiveResources = resources.filter((r) => r.positive)
  const negativeResources = resources.filter((r) => !r.positive)
  const positiveTotals = positiveResources.length > 0 ? sumTotals(positiveResources) : null
  const negativeTotals = negativeResources.length > 0 ? sumTotals(negativeResources) : null

  return (
    <details className="group">
      <summary className="cursor-pointer list-none [&::-webkit-details-marker]:hidden flex items-center gap-2 py-1">
        <span className="text-xs text-[var(--c-text-dim)] transition-transform group-open:rotate-90 shrink-0">▶</span>
        <span className="text-sm font-medium truncate text-[var(--c-text-primary)]">{name}</span>
        <div className="flex-1 flex flex-col gap-1 min-w-16">
          {positiveTotals && (
            <Track pct={ratio(positiveTotals)} color={resourceBarColor(ratio(positiveTotals), true)} height={4} />
          )}
          {negativeTotals && (
            <Track pct={ratio(negativeTotals)} color={resourceBarColor(ratio(negativeTotals), false)} height={4} />
          )}
        </div>
      </summary>
      <div className="flex flex-col gap-2 pl-5 pt-2">
        {resources.map((r) => (
          <ResourceBar key={r.id} resource={r} />
        ))}
      </div>
    </details>
  )
}

export function ResourceOverview() {
  const { data } = useGamifications()
  const resources = (data?.resources ?? []).filter((r) => r.active)

  if (resources.length === 0) return null

  const standalone = resources.filter((r) => !r.resourceGroup)
  const groups = new Map<string, Resource[]>()
  for (const r of resources) {
    if (!r.resourceGroup) continue
    const list = groups.get(r.resourceGroup) ?? []
    list.push(r)
    groups.set(r.resourceGroup, list)
  }

  return (
    <div className="hud-panel hud-frame hud-clip">
      <div className="hud-panel-header">Resources</div>
      <div className="flex flex-col gap-3 p-3">
        {standalone.map((r) => (
          <ResourceBar key={r.id} resource={r} />
        ))}
        {[...groups.entries()].map(([name, groupResources]) => (
          <GroupSection key={name} name={name} resources={groupResources} />
        ))}
      </div>
    </div>
  )
}
