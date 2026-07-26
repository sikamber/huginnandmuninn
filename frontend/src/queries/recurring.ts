import { useQuery } from "@tanstack/react-query"
import type { LevelType } from "./actionables"

export type ThresholdOperator = "gte" | "lt"

// --- Recurring task templates ----------------------------------------------

type RecurringTaskTemplateFromAPI = {
  id: string
  title: string
  text: string
  quest_id?: string
  active: boolean
  active_weekdays: boolean
  active_weekends: boolean
  start_time_of_day?: string
  end_time_of_day?: string
  weekend_start_time_of_day?: string
  weekend_end_time_of_day?: string
  energy?: LevelType
  context_tags?: string[]
  reward_resource_id?: string
  reward_skill_id?: string
  reward_amount?: number
  threshold_resource_id?: string
  threshold_operator?: ThresholdOperator
  threshold_value?: number
  last_generated_date?: string
  last_created_task_id?: string
}

export type RecurringTaskTemplate = {
  id: string
  title: string
  text: string
  questId?: string
  active: boolean
  activeWeekdays: boolean
  activeWeekends: boolean
  startTimeOfDay?: string
  endTimeOfDay?: string
  weekendStartTimeOfDay?: string
  weekendEndTimeOfDay?: string
  energy?: LevelType
  contextTags?: string[]
  rewardResourceId?: string
  rewardSkillId?: string
  rewardAmount?: number
  thresholdResourceId?: string
  thresholdOperator?: ThresholdOperator
  thresholdValue?: number
  lastGeneratedDate?: string
  lastCreatedTaskId?: string
}

function toRecurringTaskTemplate(t: RecurringTaskTemplateFromAPI): RecurringTaskTemplate {
  return {
    id: t.id,
    title: t.title,
    text: t.text,
    questId: t.quest_id,
    active: t.active,
    activeWeekdays: t.active_weekdays,
    activeWeekends: t.active_weekends,
    startTimeOfDay: t.start_time_of_day,
    endTimeOfDay: t.end_time_of_day,
    weekendStartTimeOfDay: t.weekend_start_time_of_day,
    weekendEndTimeOfDay: t.weekend_end_time_of_day,
    energy: t.energy,
    contextTags: t.context_tags,
    rewardResourceId: t.reward_resource_id,
    rewardSkillId: t.reward_skill_id,
    rewardAmount: t.reward_amount,
    thresholdResourceId: t.threshold_resource_id,
    thresholdOperator: t.threshold_operator,
    thresholdValue: t.threshold_value,
    lastGeneratedDate: t.last_generated_date,
    lastCreatedTaskId: t.last_created_task_id,
  }
}

export const recurringTaskTemplatesKey = ["recurring-task-templates"] as const

export function useRecurringTaskTemplates() {
  return useQuery({
    queryKey: recurringTaskTemplatesKey,
    queryFn: async (): Promise<RecurringTaskTemplate[]> => {
      const res = await fetch("/recurring-task-templates")
      if (!res.ok) throw new Error("Failed to fetch recurring task templates")
      const raw: { recurring_task_templates: RecurringTaskTemplateFromAPI[] } = await res.json()
      return raw.recurring_task_templates.map(toRecurringTaskTemplate)
    },
  })
}

// --- Recurring time event templates -----------------------------------------

type RecurringTimeEventTemplateFromAPI = {
  id: string
  title: string
  text: string
  active: boolean
  active_weekdays: boolean
  active_weekends: boolean
  start_time_of_day?: string
  end_time_of_day?: string
  weekend_start_time_of_day?: string
  weekend_end_time_of_day?: string
  resource_id?: string
  resource_amount?: number
  threshold_resource_id?: string
  threshold_operator?: ThresholdOperator
  threshold_value?: number
  last_generated_date?: string
  last_created_time_event_id?: string
}

export type RecurringTimeEventTemplate = {
  id: string
  title: string
  text: string
  active: boolean
  activeWeekdays: boolean
  activeWeekends: boolean
  startTimeOfDay?: string
  endTimeOfDay?: string
  weekendStartTimeOfDay?: string
  weekendEndTimeOfDay?: string
  resourceId?: string
  resourceAmount?: number
  thresholdResourceId?: string
  thresholdOperator?: ThresholdOperator
  thresholdValue?: number
  lastGeneratedDate?: string
  lastCreatedTimeEventId?: string
}

function toRecurringTimeEventTemplate(t: RecurringTimeEventTemplateFromAPI): RecurringTimeEventTemplate {
  return {
    id: t.id,
    title: t.title,
    text: t.text,
    active: t.active,
    activeWeekdays: t.active_weekdays,
    activeWeekends: t.active_weekends,
    startTimeOfDay: t.start_time_of_day,
    endTimeOfDay: t.end_time_of_day,
    weekendStartTimeOfDay: t.weekend_start_time_of_day,
    weekendEndTimeOfDay: t.weekend_end_time_of_day,
    resourceId: t.resource_id,
    resourceAmount: t.resource_amount,
    thresholdResourceId: t.threshold_resource_id,
    thresholdOperator: t.threshold_operator,
    thresholdValue: t.threshold_value,
    lastGeneratedDate: t.last_generated_date,
    lastCreatedTimeEventId: t.last_created_time_event_id,
  }
}

export const recurringTimeEventTemplatesKey = ["recurring-time-event-templates"] as const

export function useRecurringTimeEventTemplates() {
  return useQuery({
    queryKey: recurringTimeEventTemplatesKey,
    queryFn: async (): Promise<RecurringTimeEventTemplate[]> => {
      const res = await fetch("/recurring-time-event-templates")
      if (!res.ok) throw new Error("Failed to fetch recurring time event templates")
      const raw: { recurring_time_event_templates: RecurringTimeEventTemplateFromAPI[] } = await res.json()
      return raw.recurring_time_event_templates.map(toRecurringTimeEventTemplate)
    },
  })
}

// --- Recreate rules ----------------------------------------------------------

type RecreateRuleFromAPI = {
  id: string
  title: string
  text: string
  task_id?: string
  new_title?: string
  new_text?: string
  quest_id?: string
  offset_days?: number
  energy?: LevelType
  context_tags?: string[]
  reward_resource_id?: string
  reward_skill_id?: string
  reward_amount?: number
  active: boolean
  overdue_penalty_resource_id?: string
  overdue_penalty_rate?: number
  last_penalty_applied_at?: string
}

export type RecreateRule = {
  id: string
  title: string
  text: string
  taskId?: string
  newTitle?: string
  newText?: string
  questId?: string
  offsetDays?: number
  energy?: LevelType
  contextTags?: string[]
  rewardResourceId?: string
  rewardSkillId?: string
  rewardAmount?: number
  active: boolean
  overduePenaltyResourceId?: string
  overduePenaltyRate?: number
  lastPenaltyAppliedAt?: string
}

function toRecreateRule(r: RecreateRuleFromAPI): RecreateRule {
  return {
    id: r.id,
    title: r.title,
    text: r.text,
    taskId: r.task_id,
    newTitle: r.new_title,
    newText: r.new_text,
    questId: r.quest_id,
    offsetDays: r.offset_days,
    energy: r.energy,
    contextTags: r.context_tags,
    rewardResourceId: r.reward_resource_id,
    rewardSkillId: r.reward_skill_id,
    rewardAmount: r.reward_amount,
    active: r.active,
    overduePenaltyResourceId: r.overdue_penalty_resource_id,
    overduePenaltyRate: r.overdue_penalty_rate,
    lastPenaltyAppliedAt: r.last_penalty_applied_at,
  }
}

export const recreateRulesKey = ["recreate-rules"] as const

export function useRecreateRules() {
  return useQuery({
    queryKey: recreateRulesKey,
    queryFn: async (): Promise<RecreateRule[]> => {
      const res = await fetch("/recreate-rules")
      if (!res.ok) throw new Error("Failed to fetch recreate rules")
      const raw: { recreate_rules: RecreateRuleFromAPI[] } = await res.json()
      return raw.recreate_rules.map(toRecreateRule)
    },
  })
}
