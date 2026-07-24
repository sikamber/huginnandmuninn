import { useMutation, useQueryClient } from "@tanstack/react-query"
import { triggerEventsKey, triggerEventRewardsKey } from "../queries/trigger-events"
import { gamificationsKey } from "../queries/gamifications"
import type { Reward } from "../queries/actionables"

async function request(url: string, method: "POST" | "PATCH", body?: unknown) {
  const res = await fetch(url, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  })
  if (!res.ok) {
    const detail = await res.json().then(d => d.detail).catch(() => res.statusText)
    throw new Error(detail)
  }
  return res.json()
}

function invalidateTriggerEvents(queryClient: ReturnType<typeof useQueryClient>) {
  queryClient.invalidateQueries({ queryKey: triggerEventsKey })
}

export function useCreateTriggerEvent() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: { title: string; text?: string; active?: boolean }) =>
      request("/trigger-events", "POST", {
        title: input.title,
        text: input.text ?? "",
        active: input.active ?? true,
      }),
    onSuccess: () => invalidateTriggerEvents(queryClient),
  })
}

export function useUpdateTriggerEvent() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, ...input }: {
      id: string
      title?: string
      text?: string
      active?: boolean
      archived?: boolean
    }) => request(`/trigger-events/${id}`, "PATCH", input),
    onSuccess: () => invalidateTriggerEvents(queryClient),
  })
}

export type TriggerRewardInput = {
  skillId?: string
  resourceId?: string
  amount: number
}

export function useSetTriggerEventRewards() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ triggerEventId, rewards }: { triggerEventId: string; rewards: TriggerRewardInput[] }) =>
      request(`/trigger-events/${triggerEventId}/rewards`, "POST", rewards.map(r => ({
        skill_id: r.skillId ?? null,
        resource_id: r.resourceId ?? null,
        amount: r.amount,
      }))),
    onSuccess: (_data, { triggerEventId }) =>
      queryClient.invalidateQueries({ queryKey: triggerEventRewardsKey(triggerEventId) }),
  })
}

type FireResult = { applied: { skill_id?: string; resource_id?: string; amount: number }[] }

export function useFireTriggerEvent() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (triggerEventId: string): Promise<Reward[]> => {
      const result: FireResult = await request(`/trigger-events/${triggerEventId}/fire`, "POST")
      return result.applied.map((r, i) => ({
        id: `${triggerEventId}-${i}`,
        skillId: r.skill_id,
        resourceId: r.resource_id,
        amount: r.amount,
      }))
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: gamificationsKey }),
  })
}
