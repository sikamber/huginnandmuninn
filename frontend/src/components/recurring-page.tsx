import { useMemo } from "react";
import { useActiveActionables } from "../queries/actionables";
import {
  useRecurringTaskTemplates,
  useRecurringTimeEventTemplates,
  useRecreateRules,
  type RecurringTaskTemplate,
  type RecurringTimeEventTemplate,
  type RecreateRule,
  type ThresholdOperator,
} from "../queries/recurring";
import { useSkillAndResourceLookup } from "./reward-badges";
import { BatteryChip } from "./chips";

const TAG_CLASS = "font-mono text-[0.65rem] uppercase tracking-wide px-1.5 py-0.5 border border-[var(--c-border)] text-[var(--c-text-dim)]";
const INACTIVE_CLASS = "font-mono text-[0.65rem] uppercase tracking-wide px-1.5 py-0.5 border border-[var(--c-danger)]/40 bg-[var(--c-danger)]/10 text-[var(--c-danger)]";

function formatTimeOfDay(hms?: string): string | undefined {
  return hms?.slice(0, 5);
}

function scheduleText(template: {
  activeWeekdays: boolean;
  activeWeekends: boolean;
  startTimeOfDay?: string;
  endTimeOfDay?: string;
  weekendStartTimeOfDay?: string;
  weekendEndTimeOfDay?: string;
}): string {
  const weekdayStart = formatTimeOfDay(template.startTimeOfDay);
  const weekdayEnd = formatTimeOfDay(template.endTimeOfDay);
  const weekdayWindow = weekdayStart ? `${weekdayStart}${weekdayEnd ? `–${weekdayEnd}` : ""}` : "all day";

  const weekendStart = formatTimeOfDay(template.weekendStartTimeOfDay) ?? weekdayStart;
  const weekendEnd = formatTimeOfDay(template.weekendEndTimeOfDay) ?? weekdayEnd;
  const weekendWindow = weekendStart ? `${weekendStart}${weekendEnd ? `–${weekendEnd}` : ""}` : "all day";

  if (!template.activeWeekdays && !template.activeWeekends) return "never (both weekdays and weekends off)";
  if (template.activeWeekdays && template.activeWeekends && weekdayWindow === weekendWindow) {
    return `every day, ${weekdayWindow}`;
  }
  const parts: string[] = [];
  parts.push(template.activeWeekdays ? `weekdays ${weekdayWindow}` : "weekdays off");
  parts.push(template.activeWeekends ? `weekends ${weekendWindow}` : "weekends off");
  return parts.join(" · ");
}

function thresholdText(
  resourceTitle: string | undefined,
  operator: ThresholdOperator | undefined,
  value: number | undefined,
): string | null {
  if (!operator || value === undefined) return null;
  return `gated: ${resourceTitle ?? "resource"} ${operator === "gte" ? "≥" : "<"} ${value}`;
}

function CardShell({ title, active, children, corner }: {
  title: string;
  active: boolean;
  children: React.ReactNode;
  corner?: React.ReactNode;
}) {
  return (
    <div className="border border-[var(--c-border)] bg-[var(--c-bg-panel)] p-3" style={{ opacity: active ? 1 : 0.55 }}>
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-2 min-w-0">
          <span className="truncate font-mono font-bold text-sm text-[var(--c-text-primary)]">{title}</span>
          {!active && <span className={INACTIVE_CLASS}>inactive</span>}
        </div>
        {corner && <div className="text-xs text-[var(--c-text-dim)] shrink-0">{corner}</div>}
      </div>
      <div className="mt-1.5 flex flex-col gap-1 text-sm text-[var(--c-text-secondary)]">
        {children}
      </div>
    </div>
  );
}

function useNameLookups() {
  const { data } = useActiveActionables();
  const { skills, resources } = useSkillAndResourceLookup();
  return useMemo(() => {
    const quests = new Map<string, string>();
    for (const q of data?.quests ?? []) quests.set(q.id, q.title);
    const tasks = new Map<string, string>();
    for (const t of data?.tasks ?? []) tasks.set(t.id, t.title);
    return { quests, tasks, skills, resources };
  }, [data, skills, resources]);
}

function rewardText(
  skillTitle: string | undefined,
  resourceTitle: string | undefined,
  amount: number | undefined,
): string | null {
  if (amount === undefined) return null;
  const sign = amount >= 0 ? "+" : "";
  if (skillTitle !== undefined || resourceTitle !== undefined) {
    return `reward: ${sign}${amount} ${skillTitle ? `XP to ${skillTitle}` : resourceTitle}`;
  }
  return null;
}

function RecurringTaskCard({ template, quests, skills, resources }: {
  template: RecurringTaskTemplate;
  quests: Map<string, string>;
  skills: Map<string, { title: string }>;
  resources: Map<string, { title: string }>;
}) {
  const reward = rewardText(
    template.rewardSkillId ? skills.get(template.rewardSkillId)?.title : undefined,
    template.rewardResourceId ? resources.get(template.rewardResourceId)?.title : undefined,
    template.rewardAmount,
  );
  const threshold = thresholdText(
    template.thresholdResourceId ? resources.get(template.thresholdResourceId)?.title : undefined,
    template.thresholdOperator,
    template.thresholdValue,
  );

  return (
    <CardShell
      title={template.title}
      active={template.active}
      corner={template.lastGeneratedDate ? `last: ${template.lastGeneratedDate}` : "never generated"}
    >
      <div>{scheduleText(template)}</div>
      <div className="flex items-center gap-2 flex-wrap">
        <span>quest: {(template.questId && quests.get(template.questId)) ?? "—"}</span>
        {template.energy && <BatteryChip level={template.energy} />}
        {template.contextTags?.map((tag) => <span key={tag} className={TAG_CLASS}>{tag}</span>)}
      </div>
      {reward && <div>{reward}</div>}
      {threshold && <div className="text-[var(--c-text-dim)]">{threshold}</div>}
    </CardShell>
  );
}

function RecurringTimeEventCard({ template, resources }: {
  template: RecurringTimeEventTemplate;
  resources: Map<string, { title: string }>;
}) {
  const resourceDelta = template.resourceId && template.resourceAmount !== undefined
    ? `${template.resourceAmount >= 0 ? "+" : ""}${template.resourceAmount} ${resources.get(template.resourceId)?.title ?? "resource"}`
    : null;
  const threshold = thresholdText(
    template.thresholdResourceId ? resources.get(template.thresholdResourceId)?.title : undefined,
    template.thresholdOperator,
    template.thresholdValue,
  );

  return (
    <CardShell
      title={template.title}
      active={template.active}
      corner={template.lastGeneratedDate ? `last: ${template.lastGeneratedDate}` : "never generated"}
    >
      <div>{scheduleText(template)}</div>
      {resourceDelta && <div>on trigger: {resourceDelta}</div>}
      {threshold && <div className="text-[var(--c-text-dim)]">{threshold}</div>}
    </CardShell>
  );
}

function RecreateRuleCard({ rule, quests, tasks, skills, resources }: {
  rule: RecreateRule;
  quests: Map<string, string>;
  tasks: Map<string, string>;
  skills: Map<string, { title: string }>;
  resources: Map<string, { title: string }>;
}) {
  const reward = rewardText(
    rule.rewardSkillId ? skills.get(rule.rewardSkillId)?.title : undefined,
    rule.rewardResourceId ? resources.get(rule.rewardResourceId)?.title : undefined,
    rule.rewardAmount,
  );
  const watchedTitle = rule.taskId ? tasks.get(rule.taskId) : undefined;

  return (
    <CardShell title={rule.newTitle || rule.title} active={rule.active}>
      <div>
        watching: {watchedTitle ?? (rule.taskId ? "(not in the active list)" : "—")}
        {" → fires "}
        {rule.offsetDays !== undefined ? `${rule.offsetDays}d after completion` : "immediately"}
      </div>
      <div className="flex items-center gap-2 flex-wrap">
        <span>quest: {(rule.questId && quests.get(rule.questId)) ?? "—"}</span>
        {rule.energy && <BatteryChip level={rule.energy} />}
        {rule.contextTags?.map((tag) => <span key={tag} className={TAG_CLASS}>{tag}</span>)}
      </div>
      {reward && <div>{reward}</div>}
      {rule.overduePenaltyResourceId && rule.overduePenaltyRate !== undefined && (
        <div className="text-[var(--c-danger)]">
          overdue penalty: {rule.overduePenaltyRate}/day to {resources.get(rule.overduePenaltyResourceId)?.title ?? "resource"}
        </div>
      )}
    </CardShell>
  );
}

function Section({ title, children, empty }: { title: string; children: React.ReactNode; empty: boolean }) {
  return (
    <div className="mb-5">
      <div className="font-mono font-bold text-sm uppercase tracking-wide border-b border-[var(--c-border)] py-1 mb-2 text-[var(--c-text-primary)]">{title}</div>
      {empty
        ? <div className="text-xs text-[var(--c-text-dim)] py-1">none set up</div>
        : <div className="flex flex-col gap-2">{children}</div>}
    </div>
  );
}

export function RecurringPage() {
  const { data: taskTemplates, error: taskTemplatesError } = useRecurringTaskTemplates();
  const { data: timeEventTemplates, error: timeEventTemplatesError } = useRecurringTimeEventTemplates();
  const { data: recreateRules, error: recreateRulesError } = useRecreateRules();
  const { quests, tasks, skills, resources } = useNameLookups();

  if (taskTemplatesError || timeEventTemplatesError || recreateRulesError) {
    return <div className="text-[var(--c-danger)] text-sm">Error loading recurring setup!</div>;
  }
  if (!taskTemplates || !timeEventTemplates || !recreateRules) {
    return <div className="text-[var(--c-text-dim)]">Loading…</div>;
  }

  return (
    <div>
      <Section title="Recurring tasks" empty={taskTemplates.length === 0}>
        {taskTemplates.map((t) => (
          <RecurringTaskCard key={t.id} template={t} quests={quests} skills={skills} resources={resources} />
        ))}
      </Section>

      <Section title="Recurring time events" empty={timeEventTemplates.length === 0}>
        {timeEventTemplates.map((t) => (
          <RecurringTimeEventCard key={t.id} template={t} resources={resources} />
        ))}
      </Section>

      <Section title="Recreate rules" empty={recreateRules.length === 0}>
        {recreateRules.map((r) => (
          <RecreateRuleCard key={r.id} rule={r} quests={quests} tasks={tasks} skills={skills} resources={resources} />
        ))}
      </Section>
    </div>
  );
}
