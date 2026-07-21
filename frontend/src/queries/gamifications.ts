import { useQuery } from "@tanstack/react-query"

export type RegenMode = "none" | "fixed" | "proportional"

type LevelProgressFromAPI = {
  level: number
  xp_into_level: number
  xp_for_next_level: number
}

type SkillFromAPI = LevelProgressFromAPI & {
  id: string
  title: string
  text: string
  xp: number
}

type SkillTreeFromAPI = LevelProgressFromAPI & {
  id: string
  title: string
  text: string
  total_xp: number
  skills: SkillFromAPI[]
}

type ResourceFromAPI = {
  id: string
  title: string
  text: string
  amount: number
  maximum: number
  positive: boolean
  active: boolean
  resource_group: string | null
  regen_mode: RegenMode
  regen_rate: number
  default_amount: number | null
  last_regen_at: string | null
}

type GamificationResponse = {
  skill_trees: SkillTreeFromAPI[]
  orphan_skills: SkillFromAPI[]
  resources: ResourceFromAPI[]
}


type LevelProgress = {
  level: number
  xpIntoLevel: number
  xpForNextLevel: number
}

export type Skill = LevelProgress & {
  id: string
  title: string
  text: string
  xp: number
}

export type SkillTree = LevelProgress & {
  id: string
  title: string
  text: string
  totalXp: number
  skills: Skill[]
}

export type Resource = {
  id: string
  title: string
  text: string
  amount: number
  maximum: number
  positive: boolean
  active: boolean
  resourceGroup: string | null
  regenMode: RegenMode
  regenRate: number
  defaultAmount: number | null
  lastRegenAt: string | null
}

export type GamificationsData = {
  skillTrees: SkillTree[]
  orphanSkills: Skill[]
  resources: Resource[]
}


function toSkill(item: SkillFromAPI): Skill {
  return {
    id: item.id,
    title: item.title,
    text: item.text,
    xp: item.xp,
    level: item.level,
    xpIntoLevel: item.xp_into_level,
    xpForNextLevel: item.xp_for_next_level,
  }
}

function toSkillTree(item: SkillTreeFromAPI): SkillTree {
  return {
    id: item.id,
    title: item.title,
    text: item.text,
    totalXp: item.total_xp,
    level: item.level,
    xpIntoLevel: item.xp_into_level,
    xpForNextLevel: item.xp_for_next_level,
    skills: item.skills.map(toSkill),
  }
}

function toResource(item: ResourceFromAPI): Resource {
  return {
    id: item.id,
    title: item.title,
    text: item.text,
    amount: item.amount,
    maximum: item.maximum,
    positive: item.positive,
    active: item.active,
    resourceGroup: item.resource_group,
    regenMode: item.regen_mode,
    regenRate: item.regen_rate,
    defaultAmount: item.default_amount,
    lastRegenAt: item.last_regen_at,
  }
}

function toGamificationsData(response: GamificationResponse): GamificationsData {
  return {
    skillTrees: response.skill_trees.map(toSkillTree),
    orphanSkills: response.orphan_skills.map(toSkill),
    resources: response.resources.map(toResource),
  }
}
// --- Query -------------------------------------------------

export const gamificationsKey = ["gamification"] as const

async function fetchGamifications(): Promise<GamificationsData> {
  const res = await fetch("/gamification")
  if (!res.ok) throw new Error("Failed to fetch gamification data")
  const raw: GamificationResponse = await res.json()
  return toGamificationsData(raw)
}

export function useGamifications() {
  return useQuery({
    queryKey: gamificationsKey,
    queryFn: fetchGamifications,
  })
}
