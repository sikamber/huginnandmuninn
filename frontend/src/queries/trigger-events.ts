import { useQuery } from "@tanstack/react-query"
import type { Reward } from "./actionables"

type TriggerEventFromAPI = {
  id: string
  title: string
  text: string
  created_at: string
  updated_at: string
  active: boolean
  archived: boolean
}

type TriggerEventsResponse = {
  trigger_events: TriggerEventFromAPI[]
}

type TriggerRewardFromAPI = {
  id: string
  skill_id?: string
  resource_id?: string
  amount: number
}

type TriggerEventRewardsResponse = {
  rewards: TriggerRewardFromAPI[]
}

export type TriggerEvent = {
  id: string
  title: string
  text: string
  createdAt: string
  updatedAt: string
  active: boolean
  archived: boolean
}

function toTriggerEvent(event: TriggerEventFromAPI): TriggerEvent {
  return {
    id: event.id,
    title: event.title,
    text: event.text,
    createdAt: event.created_at,
    updatedAt: event.updated_at,
    active: event.active,
    archived: event.archived,
  }
}

export function toTriggerReward(reward: TriggerRewardFromAPI): Reward {
  return {
    id: reward.id,
    skillId: reward.skill_id,
    resourceId: reward.resource_id,
    amount: reward.amount,
  }
}

// --- Queries -------------------------------------------------

export const triggerEventsKey = ["trigger-events"] as const

async function fetchTriggerEvents(params: { active?: boolean; includeArchived?: boolean }): Promise<TriggerEvent[]> {
  const query = new URLSearchParams()
  if (params.active !== undefined) query.set("active", String(params.active))
  if (params.includeArchived) query.set("include_archived", "true")
  const res = await fetch(`/trigger-events?${query}`)
  if (!res.ok) throw new Error("Failed to fetch trigger events")
  const raw: TriggerEventsResponse = await res.json()
  return raw.trigger_events.map(toTriggerEvent)
}

// For the collapsible sidebar box (only active trigger events, with a fire button).
export function useActiveTriggerEvents() {
  return useQuery({
    queryKey: [...triggerEventsKey, { active: true }] as const,
    queryFn: () => fetchTriggerEvents({ active: true }),
  })
}

// For the Settings management tab (everything, including archived, so it can be un-archived).
export function useAllTriggerEvents() {
  return useQuery({
    queryKey: [...triggerEventsKey, { all: true }] as const,
    queryFn: () => fetchTriggerEvents({ includeArchived: true }),
  })
}

export function triggerEventRewardsKey(triggerEventId: string) {
  return [...triggerEventsKey, triggerEventId, "rewards"] as const
}

async function fetchTriggerEventRewards(triggerEventId: string): Promise<Reward[]> {
  const res = await fetch(`/trigger-events/${triggerEventId}/rewards`)
  if (!res.ok) throw new Error("Failed to fetch trigger event rewards")
  const raw: TriggerEventRewardsResponse = await res.json()
  return raw.rewards.map(toTriggerReward)
}

export function useTriggerEventRewards(triggerEventId: string) {
  return useQuery({
    queryKey: triggerEventRewardsKey(triggerEventId),
    queryFn: () => fetchTriggerEventRewards(triggerEventId),
    enabled: triggerEventId !== "",
  })
}
