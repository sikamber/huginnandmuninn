import { useMemo } from "react";
import type { Reward } from "../queries/actionables";
import { useGamifications } from "../queries/gamifications";
import { SparklesIcon, ArrowTrendingUpIcon, ArrowTrendingDownIcon } from "@heroicons/react/24/outline";

export function formatAmount(amount: number): string {
  return amount > 0 ? `+${amount}` : `${amount}`;
}

export function useSkillAndResourceLookup() {
  const { data } = useGamifications();
  return useMemo(() => {
    const skills = new Map<string, { title: string }>();
    for (const tree of data?.skillTrees ?? []) for (const s of tree.skills) skills.set(s.id, s);
    for (const s of data?.orphanSkills ?? []) skills.set(s.id, s);
    const resources = new Map<string, { title: string; positive: boolean }>();
    for (const r of data?.resources ?? []) resources.set(r.id, r);
    return { skills, resources };
  }, [data]);
}

export function useRewardLines(rewards?: Reward[]) {
  const { skills, resources } = useSkillAndResourceLookup();

  return useMemo(() => {
    const skillLines: string[] = [];
    const positiveLines: string[] = [];
    const negativeLines: string[] = [];

    for (const r of rewards ?? []) {
      if (r.skillId) {
        const skill = skills.get(r.skillId);
        skillLines.push(`${formatAmount(r.amount)} XP${skill ? ` to ${skill.title}` : ""}`);
      } else if (r.resourceId) {
        const resource = resources.get(r.resourceId);
        const isGood = resource ? resource.positive === r.amount >= 0 : r.amount >= 0;
        const line = `${formatAmount(r.amount)} ${resource?.title ?? "resource"}`;
        (isGood ? positiveLines : negativeLines).push(line);
      }
    }

    return { skillLines, positiveLines, negativeLines };
  }, [rewards, skills, resources]);
}

export function RewardBadges({ rewards }: { rewards?: Reward[] }) {
  const { skillLines, positiveLines, negativeLines } = useRewardLines(rewards);

  if (!rewards || rewards.length === 0) return null;

  return (
    <span className="inline-flex items-center gap-1">
      {skillLines.length > 0 && (
        <span title={skillLines.join("\n")} className="inline-flex text-[var(--c-accent)] cursor-help">
          <SparklesIcon className="w-4 h-4" />
        </span>
      )}
      {positiveLines.length > 0 && (
        <span title={positiveLines.join("\n")} className="inline-flex text-[var(--c-success)] cursor-help">
          <ArrowTrendingUpIcon className="w-4 h-4" />
        </span>
      )}
      {negativeLines.length > 0 && (
        <span title={negativeLines.join("\n")} className="inline-flex text-[var(--c-danger)] cursor-help">
          <ArrowTrendingDownIcon className="w-4 h-4" />
        </span>
      )}
    </span>
  );
}
