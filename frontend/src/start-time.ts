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
