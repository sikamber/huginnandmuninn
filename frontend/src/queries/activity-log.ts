import { useQuery } from "@tanstack/react-query"

type AICallFromAPI = {
  id: string
  title: string
  created_at: string
  request_tokens: number
  response_tokens: number
  total_tokens: number
  messages: string
  tool_events: string
}

type LogEntryFromAPI = {
  id: string
  title: string
  text: string
  created_at: string
}


export type AICall = {
  id: string
  title: string
  createdAt: string
  requestTokens: number
  responseTokens: number
  totalTokens: number
  messages: string
  toolEvents: string[]
}

export type LogEntry = {
  id: string
  title: string
  text: string
  createdAt: string
}

export type ActivityItem =
  | { kind: "ai_call"; data: AICall }
  | { kind: "log_entry"; data: LogEntry }


function toAICall(item: AICallFromAPI): AICall {
  let toolEvents: string[] = []
  try {
    toolEvents = item.tool_events ? JSON.parse(item.tool_events) : []
  } catch {
    toolEvents = []
  }
  return {
    id: item.id,
    title: item.title,
    createdAt: item.created_at,
    requestTokens: item.request_tokens,
    responseTokens: item.response_tokens,
    totalTokens: item.total_tokens,
    messages: item.messages,
    toolEvents,
  }
}

function toLogEntry(item: LogEntryFromAPI): LogEntry {
  return {
    id: item.id,
    title: item.title,
    text: item.text,
    createdAt: item.created_at,
  }
}

// --- Query -------------------------------------------------

export const activityLogKey = ["activity-log"] as const

async function fetchActivityLog(): Promise<ActivityItem[]> {
  const [callsRes, entriesRes] = await Promise.all([
    fetch("/ai-calls"),
    fetch("/log-entries"),
  ])
  if (!callsRes.ok) throw new Error("Failed to fetch ai-calls")
  if (!entriesRes.ok) throw new Error("Failed to fetch log-entries")

  const calls: AICallFromAPI[] = await callsRes.json()
  const entries: LogEntryFromAPI[] = await entriesRes.json()

  const items: ActivityItem[] = [
    ...calls.map(c => ({ kind: "ai_call" as const, data: toAICall(c) })),
    ...entries.map(e => ({ kind: "log_entry" as const, data: toLogEntry(e) })),
  ]
  items.sort((a, b) => b.data.createdAt.localeCompare(a.data.createdAt))
  return items
}

export function useActivityLog() {
  return useQuery({
    queryKey: activityLogKey,
    queryFn: fetchActivityLog,
  })
}
