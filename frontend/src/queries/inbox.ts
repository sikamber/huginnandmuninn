import { useQuery } from "@tanstack/react-query"

type InboxItemFromAPI = {
  id: string
  text: string
  status: string
}

type InboxNextResponse = {
  item: InboxItemFromAPI | null
  count: number
}

export type InboxItem = {
  id: string
  text: string
  status: string
}

export type InboxNextData = {
  item: InboxItem | null
  count: number
}

function toInboxItem(item: InboxItemFromAPI): InboxItem {
  return {
    id: item.id,
    text: item.text,
    status: item.status,
  }
}

function toInboxNextData(response: InboxNextResponse): InboxNextData {
  return {
    item: response.item ? toInboxItem(response.item) : null,
    count: response.count,
  }
}

// --- Query -------------------------------------------------

export const inboxNextKey = ["inbox", "next"] as const

async function fetchInboxNext(): Promise<InboxNextData> {
  const res = await fetch("/inbox/next")
  if (!res.ok) throw new Error("Failed to fetch inbox")
  const raw: InboxNextResponse = await res.json()
  return toInboxNextData(raw)
}

export function useInboxNext() {
  return useQuery({
    queryKey: inboxNextKey,
    queryFn: fetchInboxNext,
  })
}
