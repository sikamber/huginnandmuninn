import { useQuery } from "@tanstack/react-query"
import { useMemo } from "react"

type StatusType = "available" | "active" | "tracked" | "done" | "evaluated"
type LevelType = "low" | "medium" | "high"

type ActionableItemFromAPI = {
  id: string
  title: string
  text: string
  created_at: string
  updated_at: string
  status: StatusType
  completed_at?: string
  deadline?: string
  threat_level?: LevelType
  energy?: LevelType
  size?: number
  defer_until?: string
  prerequisite_id?: string
  user_review_flag?: boolean
  user_review_text?: string
  last_user_review: string
}

type QuestLineFromAPI = ActionableItemFromAPI

type QuestFromAPI = ActionableItemFromAPI & {
  quest_line_id?: string
}

type TaskFromAPI = ActionableItemFromAPI & {
  quest_id?: string
  context_tags?: string[]
}

type ActionablesResponse = {
  quest_lines: QuestLineFromAPI[]
  quests: QuestFromAPI[]
  tasks: TaskFromAPI[]
}

export type QuestLine = QuestLineFromAPI
export type Quest = QuestFromAPI
export type Task = TaskFromAPI

export const actionablesKey = ["actionables", "active"] as const

async function fetchActiveActionables(): Promise<ActionablesResponse> {
  const res = await fetch("/actionables")
  if (!res.ok) throw new Error("Failed to fetch actionables")
  return res.json()
}

export function useActiveActionables() {
  return useQuery({
    queryKey: actionablesKey,
    queryFn: fetchActiveActionables,
  })
}

export function useGetQuestsForQuestLine() {
  const { data } = useActiveActionables()
  return useMemo(() => {
    const quests = data?.quests ?? []

    // Build index of quests by questlines once per memo:
    const byQuestLineId: { [key: string]: Quest[] } = {}
    for (const q of quests) {
      if (!q.quest_line_id) continue
      const indexItem = byQuestLineId[q.quest_line_id] ??= []
      indexItem.push(q)
    }

    return (questLineId: string): Quest[] =>
      byQuestLineId[questLineId] ?? []
  }, [data])
}

export function useGetTasksForQuestLine() {
  const { data } = useActiveActionables()
  return useMemo(() => {
    const tasks = data?.tasks ?? []

    // Build index of tasks by quest once per memo:
    const byQuestId: { [key: string]: Task[] } = {}
    for (const t of tasks) {
      if (!t.quest_id) continue
      const indexItem = byQuestId[t.quest_id] ??= []
      indexItem.push(t)
    }

    return (questId: string): Task[] =>
      byQuestId[questId] ?? []
  }, [data])
}
