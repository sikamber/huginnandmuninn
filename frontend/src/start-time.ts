function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate())
}

export function isFuture(iso?: string): boolean {
  return !!iso && new Date(iso).getTime() > Date.now()
}

export function hasEnded(iso?: string): boolean {
  return !!iso && new Date(iso).getTime() < Date.now()
}

export function isToday(iso?: string): boolean {
  return !!iso && startOfDay(new Date(iso)).getTime() === startOfDay(new Date()).getTime()
}

export function isNow(startIso?: string, endIso?: string): boolean {
  if (!startIso || !endIso) return false
  const now = Date.now()
  return new Date(startIso).getTime() <= now && now <= new Date(endIso).getTime()
}

// Default ordering for any list of actionables (or actionable groups): past
// (already ended or completed) first, then current, then future — each
// bucket ascending by start time, with items missing a start time sorted to
// the front of their bucket. Quests/quest lines have no endTime, so they can
// only land in the past bucket via status, never via hasEnded().
export type Timelineable = {
  status: string
  startTime?: string
  endTime?: string
  completedAt?: string
}

function timelineTier(item: Timelineable): 0 | 1 | 2 {
  const completed = item.status === "done" || item.status === "evaluated"
  if (completed || hasEnded(item.endTime)) return 0
  if (isFuture(item.startTime)) return 2
  return 1
}

function timelineKey(item: Timelineable, tier: 0 | 1 | 2): number {
  if (item.startTime) return new Date(item.startTime).getTime()
  if (tier === 0 && item.completedAt) return new Date(item.completedAt).getTime()
  return -Infinity
}

export function compareTimeline(a: Timelineable, b: Timelineable): number {
  const tierA = timelineTier(a)
  const tierB = timelineTier(b)
  if (tierA !== tierB) return tierA - tierB
  return timelineKey(a, tierA) - timelineKey(b, tierB)
}

export function sortByTimeline<T extends Timelineable>(items: T[]): T[] {
  return [...items].sort(compareTimeline)
}
