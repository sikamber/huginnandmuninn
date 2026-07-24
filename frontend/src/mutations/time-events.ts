import { useMutation, useQueryClient } from "@tanstack/react-query"
import { timeEventsKey } from "../queries/time-events"

async function request(url: string, method: "POST" | "PATCH", body: unknown) {
  const res = await fetch(url, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  })
  if (!res.ok) {
    const detail = await res.json().then(d => d.detail).catch(() => res.statusText)
    throw new Error(detail)
  }
  return res.json()
}

export function useCreateTimeEvent() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: {
      title: string
      text?: string
      startTime: string
      endTime: string
      resourceId?: string | null
      resourceAmount?: number | null
    }) =>
      request("/time-events", "POST", {
        title: input.title,
        text: input.text ?? "",
        start_time: input.startTime,
        end_time: input.endTime,
        resource_id: input.resourceId ?? null,
        resource_amount: input.resourceAmount ?? null,
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: timeEventsKey }),
  })
}

export function useUpdateTimeEvent() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, ...input }: {
      id: string
      title?: string
      text?: string
      startTime?: string
      endTime?: string
      resourceId?: string | null
      resourceAmount?: number | null
    }) =>
      request(`/time-events/${id}`, "PATCH", {
        title: input.title,
        text: input.text,
        start_time: input.startTime,
        end_time: input.endTime,
        resource_id: input.resourceId,
        resource_amount: input.resourceAmount,
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: timeEventsKey }),
  })
}
