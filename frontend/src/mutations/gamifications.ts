import { useMutation, useQueryClient } from "@tanstack/react-query"
import { gamificationsKey, type RegenMode } from "../queries/gamifications"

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

export function useSpendResource() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ resourceId, amount, reason }: { resourceId: string; amount: number; reason?: string }) =>
      request(`/resources/${resourceId}/spend`, "POST", { amount, reason }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: gamificationsKey }),
  })
}

export function useCreateSkillTree() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ title, text }: { title: string; text?: string }) =>
      request("/skill-trees", "POST", { title, text }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: gamificationsKey }),
  })
}

export function useUpdateSkillTree() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ skillTreeId, title, text }: { skillTreeId: string; title?: string; text?: string }) =>
      request(`/skill-trees/${skillTreeId}`, "PATCH", { title, text }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: gamificationsKey }),
  })
}

export function useCreateSkill() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ title, skillTreeId, text }: { title: string; skillTreeId?: string | null; text?: string }) =>
      request("/skills", "POST", { title, skill_tree_id: skillTreeId ?? null, text }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: gamificationsKey }),
  })
}

export function useUpdateSkill() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ skillId, title, skillTreeId, text }: {
      skillId: string
      title?: string
      skillTreeId?: string | null
      text?: string
    }) =>
      request(`/skills/${skillId}`, "PATCH", { title, skill_tree_id: skillTreeId, text }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: gamificationsKey }),
  })
}

export function useCreateResource() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: {
      title: string
      amount: number
      maximum?: number
      positive?: boolean
      active?: boolean
      resourceGroup?: string | null
      regenMode: RegenMode
      regenRate: number
      defaultAmount?: number | null
      text?: string
    }) =>
      request("/resources", "POST", {
        title: input.title,
        amount: input.amount,
        maximum: input.maximum ?? 100,
        positive: input.positive ?? true,
        active: input.active ?? true,
        resource_group: input.resourceGroup ?? null,
        regen_mode: input.regenMode,
        regen_rate: input.regenRate,
        default_amount: input.defaultAmount ?? null,
        text: input.text ?? "",
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: gamificationsKey }),
  })
}

export function useUpdateResource() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: {
      resourceId: string
      title?: string
      amount?: number
      maximum?: number
      positive?: boolean
      active?: boolean
      resourceGroup?: string | null
      regenMode?: RegenMode
      regenRate?: number
      defaultAmount?: number | null
      text?: string
    }) =>
      request(`/resources/${input.resourceId}`, "PATCH", {
        title: input.title,
        amount: input.amount,
        maximum: input.maximum,
        positive: input.positive,
        active: input.active,
        resource_group: input.resourceGroup,
        regen_mode: input.regenMode,
        regen_rate: input.regenRate,
        default_amount: input.defaultAmount,
        text: input.text,
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: gamificationsKey }),
  })
}
