import { useMutation, useQueryClient } from "@tanstack/react-query"
import { inboxNextKey } from "../queries/inbox"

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

export function useDropInboxItem() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (text: string) => request("/inbox", "POST", { text }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: inboxNextKey }),
  })
}

export function useAdvanceInboxItem() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ itemId, action }: { itemId: string; action: "processed" | "deferred" }) =>
      request("/inbox/advance", "POST", { item_id: itemId, action }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: inboxNextKey }),
  })
}
