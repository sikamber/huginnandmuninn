import { useMutation, useQueryClient } from "@tanstack/react-query"
import { reviewNextKey } from "../queries/review"

async function request(url: string, method: "POST", body: unknown) {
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

export function useAdvanceReview() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ itemId, itemType, action }: {
      itemId: string
      itemType: "task" | "quest" | "quest_line"
      action: "mark" | "defer" | "done"
    }) =>
      request("/review/advance", "POST", { item_id: itemId, item_type: itemType, action }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: reviewNextKey }),
  })
}
