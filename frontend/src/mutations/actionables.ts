import { useMutation, useQueryClient, type QueryClient } from "@tanstack/react-query"
import { actionablesKey, type StatusType, type ContainerStatusType, type LevelType } from "../queries/actionables"
import { gamificationsKey } from "../queries/gamifications"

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

// Completing a task/quest/quest-line can grant rewards server-side, so any
// mutation that can move status to "done" invalidates gamification data too.
export function invalidateAll(queryClient: QueryClient) {
  queryClient.invalidateQueries({ queryKey: actionablesKey })
  queryClient.invalidateQueries({ queryKey: gamificationsKey })
}

export type RewardInput = {
  skillId?: string
  resourceId?: string
  amount: number
}

function toRewardSpec(reward: RewardInput) {
  return { skill_id: reward.skillId ?? null, resource_id: reward.resourceId ?? null, amount: reward.amount }
}

// --- Tasks -----------------------------------------------------------------

export function useCreateTask() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: {
      title: string
      text?: string
      questId?: string | null
      status?: StatusType
      deadline?: string
      startTime?: string
      endTime?: string
      energy?: LevelType
      size?: number
      rewards?: RewardInput[]
    }) =>
      request("/tasks", "POST", {
        title: input.title,
        text: input.text ?? "",
        quest_id: input.questId ?? null,
        status: input.status,
        deadline: input.deadline,
        start_time: input.startTime,
        end_time: input.endTime,
        energy: input.energy,
        size: input.size,
        rewards: input.rewards?.map(toRewardSpec),
      }),
    onSuccess: () => invalidateAll(queryClient),
  })
}

export function useUpdateTask() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ taskId, ...input }: {
      taskId: string
      title?: string
      status?: StatusType
      text?: string
      deadline?: string
      startTime?: string
      endTime?: string
      energy?: LevelType
      size?: number
      questId?: string | null
      contextTags?: string[]
      archived?: boolean
    }) =>
      request(`/tasks/${taskId}`, "PATCH", {
        title: input.title,
        status: input.status,
        text: input.text,
        deadline: input.deadline,
        start_time: input.startTime,
        end_time: input.endTime,
        energy: input.energy,
        size: input.size,
        quest_id: input.questId,
        context_tags: input.contextTags,
        archived: input.archived,
      }),
    onSuccess: () => invalidateAll(queryClient),
  })
}

export function useCompleteTask() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (taskId: string) => {
      const res = await fetch(`/tasks/${taskId}/complete`, { method: "POST" })
      if (!res.ok) throw new Error("Failed to complete task")
      return res.json()
    },
    onSuccess: () => invalidateAll(queryClient),
  })
}

// --- Quests ------------------------------------------------------------

export function useCreateQuest() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: {
      title: string
      status: ContainerStatusType
      text?: string
      questLineId?: string | null
      size?: number
      deadline?: string
      startTime?: string
      threatLevel?: LevelType
      rewards?: RewardInput[]
    }) =>
      request("/quests", "POST", {
        title: input.title,
        status: input.status,
        text: input.text ?? "",
        quest_line_id: input.questLineId ?? null,
        size: input.size,
        deadline: input.deadline,
        start_time: input.startTime,
        threat_level: input.threatLevel,
        rewards: input.rewards?.map(toRewardSpec),
      }),
    onSuccess: () => invalidateAll(queryClient),
  })
}

export function useUpdateQuest() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ questId, ...input }: {
      questId: string
      title?: string
      status?: ContainerStatusType
      text?: string
      deadline?: string
      startTime?: string
      size?: number
      questLineId?: string | null
      threatLevel?: LevelType
      archived?: boolean
    }) =>
      request(`/quests/${questId}`, "PATCH", {
        title: input.title,
        status: input.status,
        text: input.text,
        deadline: input.deadline,
        start_time: input.startTime,
        size: input.size,
        quest_line_id: input.questLineId,
        threat_level: input.threatLevel,
        archived: input.archived,
      }),
    onSuccess: () => invalidateAll(queryClient),
  })
}

// --- Quest lines -------------------------------------------------------

export function useCreateQuestLine() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: {
      title: string
      status: ContainerStatusType
      text?: string
      deadline?: string
      startTime?: string
    }) =>
      request("/quest-lines", "POST", {
        title: input.title,
        status: input.status,
        text: input.text ?? "",
        deadline: input.deadline,
        start_time: input.startTime,
      }),
    onSuccess: () => invalidateAll(queryClient),
  })
}

export function useUpdateQuestLine() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ questLineId, ...input }: {
      questLineId: string
      title?: string
      status?: ContainerStatusType
      text?: string
      deadline?: string
      startTime?: string
      size?: number
      archived?: boolean
    }) =>
      request(`/quest-lines/${questLineId}`, "PATCH", {
        title: input.title,
        status: input.status,
        text: input.text,
        deadline: input.deadline,
        start_time: input.startTime,
        size: input.size,
        archived: input.archived,
      }),
    onSuccess: () => invalidateAll(queryClient),
  })
}
