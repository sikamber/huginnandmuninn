function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate())
}

export function isFuture(iso?: string): boolean {
  return !!iso && new Date(iso).getTime() > Date.now()
}

export function isLaterToday(iso?: string): boolean {
  if (!iso || !isFuture(iso)) return false
  return startOfDay(new Date(iso)).getTime() === startOfDay(new Date()).getTime()
}

export function isTomorrowOrLater(iso?: string): boolean {
  if (!iso) return false
  return startOfDay(new Date(iso)).getTime() > startOfDay(new Date()).getTime()
}
