import { useQuery } from "@tanstack/react-query"

export type RegenMode = "none" | "fixed" | "proportional"

/** The three tiers of the XP hierarchy: skills roll up into skill trees, which
 *  roll up into character classes. Level-ups are reported against all three. */
export type LevelKind = "skill" | "skill_tree" | "class"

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
  character_class_id: string | null
  total_xp: number
  skills: SkillFromAPI[]
}

type CharacterClassFromAPI = LevelProgressFromAPI & {
  id: string
  title: string
  text: string
  unlocked_at: string | null
  total_xp: number
  skill_trees: SkillTreeFromAPI[]
}

type PendingLevelUpFromAPI = {
  kind: LevelKind
  id: string
  title: string
  from_level: number
  to_level: number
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
  classes: CharacterClassFromAPI[]
  orphan_skill_trees: SkillTreeFromAPI[]
  orphan_skills: SkillFromAPI[]
  resources: ResourceFromAPI[]
  pending_level_ups: PendingLevelUpFromAPI[]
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
  characterClassId: string | null
  totalXp: number
  skills: Skill[]
}

export type CharacterClass = LevelProgress & {
  id: string
  title: string
  text: string
  unlockedAt: string | null
  totalXp: number
  skillTrees: SkillTree[]
}

export type PendingLevelUp = {
  kind: LevelKind
  id: string
  title: string
  fromLevel: number
  toLevel: number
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
  classes: CharacterClass[]
  orphanSkillTrees: SkillTree[]
  orphanSkills: Skill[]
  resources: Resource[]
  pendingLevelUps: PendingLevelUp[]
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
    characterClassId: item.character_class_id,
    totalXp: item.total_xp,
    level: item.level,
    xpIntoLevel: item.xp_into_level,
    xpForNextLevel: item.xp_for_next_level,
    skills: item.skills.map(toSkill),
  }
}

function toCharacterClass(item: CharacterClassFromAPI): CharacterClass {
  return {
    id: item.id,
    title: item.title,
    text: item.text,
    unlockedAt: item.unlocked_at,
    totalXp: item.total_xp,
    level: item.level,
    xpIntoLevel: item.xp_into_level,
    xpForNextLevel: item.xp_for_next_level,
    skillTrees: item.skill_trees.map(toSkillTree),
  }
}

function toPendingLevelUp(item: PendingLevelUpFromAPI): PendingLevelUp {
  return {
    kind: item.kind,
    id: item.id,
    title: item.title,
    fromLevel: item.from_level,
    toLevel: item.to_level,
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
    classes: response.classes.map(toCharacterClass),
    orphanSkillTrees: response.orphan_skill_trees.map(toSkillTree),
    orphanSkills: response.orphan_skills.map(toSkill),
    resources: response.resources.map(toResource),
    pendingLevelUps: response.pending_level_ups.map(toPendingLevelUp),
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

/** Every skill in the hierarchy, flattened — for lookups that don't care where
 *  a skill sits (reward badges, skill pickers). */
export function allSkills(data: GamificationsData | undefined): Skill[] {
  if (!data) return []
  return [
    ...data.classes.flatMap((c) => c.skillTrees.flatMap((t) => t.skills)),
    ...data.orphanSkillTrees.flatMap((t) => t.skills),
    ...data.orphanSkills,
  ]
}

/** Every skill tree, classed or not. */
export function allSkillTrees(data: GamificationsData | undefined): SkillTree[] {
  if (!data) return []
  return [...data.classes.flatMap((c) => c.skillTrees), ...data.orphanSkillTrees]
}
