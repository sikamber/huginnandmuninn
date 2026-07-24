import { useQuery } from "@tanstack/react-query"

type TimeEventFromAPI = {
  id: string
  title: string
  text: string
  created_at: string
  updated_at: string
  start_time: string
  end_time: string
  resource_id?: string
  resource_amount?: number
  triggered_at?: string
}

type TimeEventsResponse = {
  time_events: TimeEventFromAPI[]
}

export type TimeEvent = {
  id: string
  title: string
  text: string
  createdAt: string
  updatedAt: string
  startTime: string
  endTime: string
  resourceId?: string
  resourceAmount?: number
  triggeredAt?: string
}

function toTimeEvent(event: TimeEventFromAPI): TimeEvent {
  return {
    id: event.id,
    title: event.title,
    text: event.text,
    createdAt: event.created_at,
    updatedAt: event.updated_at,
    startTime: event.start_time,
    endTime: event.end_time,
    resourceId: event.resource_id,
    resourceAmount: event.resource_amount,
    triggeredAt: event.triggered_at,
  }
}

// --- Query -------------------------------------------------

export const timeEventsKey = ["time-events"] as const

async function fetchTimeEvents(): Promise<TimeEvent[]> {
  const res = await fetch("/time-events")
  if (!res.ok) throw new Error("Failed to fetch time events")
  const raw: TimeEventsResponse = await res.json()
  return raw.time_events.map(toTimeEvent)
}

export function useTimeEvents() {
  return useQuery({
    queryKey: timeEventsKey,
    queryFn: fetchTimeEvents,
  })
}
