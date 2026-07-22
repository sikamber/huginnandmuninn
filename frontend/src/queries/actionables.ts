import { useQuery } from "@tanstack/react-query"
import { useMemo } from "react"

export type StatusType = "available" | "active" | "tracked" | "done" | "evaluated"
export type LevelType = "low" | "medium" | "high"

type RewardFromAPI = {
  id: string
  skill_id?: string
  resource_id?: string
  amount: number
  granted_at?: string
}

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
  rewards?: RewardFromAPI[]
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

// --- camelCase app-internal shapes ---------------------------------------
// Everything past the translation step below works with these, never the
// *FromAPI types above.

export type Reward = {
  id: string
  skillId?: string
  resourceId?: string
  amount: number
  grantedAt?: string
}

type ActionableItem = {
  id: string
  title: string
  text: string
  createdAt: string
  updatedAt: string
  status: StatusType
  completedAt?: string
  deadline?: string
  threatLevel?: LevelType
  energy?: LevelType
  size?: number
  deferUntil?: string
  prerequisiteId?: string
  userReviewFlag?: boolean
  userReviewText?: string
  lastUserReview: string
  rewards?: Reward[]
}

export type QuestLine = ActionableItem

export type Quest = ActionableItem & {
  questLineId?: string
}

export type Task = ActionableItem & {
  questId?: string
  contextTags?: string[]
}

type ActionablesData = {
  questLines: QuestLine[]
  quests: Quest[]
  tasks: Task[]
}

// --- FromAPI -> camelCase translation ------------------------------------

function toReward(item: RewardFromAPI): Reward {
  return {
    id: item.id,
    skillId: item.skill_id,
    resourceId: item.resource_id,
    amount: item.amount,
    grantedAt: item.granted_at,
  }
}

function toActionableItem(item: ActionableItemFromAPI): ActionableItem {
  return {
    id: item.id,
    title: item.title,
    text: item.text,
    createdAt: item.created_at,
    updatedAt: item.updated_at,
    status: item.status,
    completedAt: item.completed_at,
    deadline: item.deadline,
    threatLevel: item.threat_level,
    energy: item.energy,
    size: item.size,
    deferUntil: item.defer_until,
    prerequisiteId: item.prerequisite_id,
    userReviewFlag: item.user_review_flag,
    userReviewText: item.user_review_text,
    lastUserReview: item.last_user_review,
    rewards: item.rewards?.map(toReward),
  }
}

function toQuestLine(questLine: QuestLineFromAPI): QuestLine {
  return toActionableItem(questLine)
}

function toQuest(quest: QuestFromAPI): Quest {
  return {
    ...toActionableItem(quest),
    questLineId: quest.quest_line_id,
  }
}

function toTask(task: TaskFromAPI): Task {
  return {
    ...toActionableItem(task),
    questId: task.quest_id,
    contextTags: task.context_tags,
  }
}

function toActionablesData(response: ActionablesResponse): ActionablesData {
  return {
    questLines: response.quest_lines.map(toQuestLine),
    quests: response.quests.map(toQuest),
    tasks: response.tasks.map(toTask),
  }
}

// --- Query ----------------------------------------------------------------

export const actionablesKey = ["actionables", "active"] as const

async function fetchActiveActionables(): Promise<ActionablesData> {
  const res = await fetch("/actionables")
  if (!res.ok) throw new Error("Failed to fetch actionables")
  const raw: ActionablesResponse = await res.json()
  return toActionablesData(raw)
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
      if (!q.questLineId) continue
      const indexItem = byQuestLineId[q.questLineId] ??= []
      indexItem.push(q)
    }

    return (questLineId: string): Quest[] =>
      byQuestLineId[questLineId] ?? []
  }, [data])
}

export function useGetTasksForQuest() {
  const { data } = useActiveActionables()
  return useMemo(() => {
    const tasks = data?.tasks ?? []

    // Build index of tasks by quest once per memo:
    const byQuestId: { [key: string]: Task[] } = {}
    for (const t of tasks) {
      if (!t.questId) continue
      const indexItem = byQuestId[t.questId] ??= []
      indexItem.push(t)
    }

    return (questId: string): Task[] =>
      byQuestId[questId] ?? []
  }, [data])
}
