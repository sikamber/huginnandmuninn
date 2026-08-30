import { useMemo, useState } from "react"
import { ChevronRightIcon, ChevronLeftIcon, LockClosedIcon } from "@heroicons/react/24/outline"
import type { Energy } from "./sidebar"
import { AiChat } from "./ai-chat"
import { LevelChip, XpBar, XpCount } from "./level-ui"
import { allSkillTrees, useGamifications } from "../queries/gamifications"
import type { CharacterClass, Skill, SkillTree } from "../queries/gamifications"
import { useActiveActionables } from "../queries/actionables"
import type { Quest, Task } from "../queries/actionables"

/** Three layers: classes and their trees on the overview, a class on its own,
 *  and a tree with its skills. Skills are only ever shown one layer down, so
 *  the top of the page stays a readable map rather than a wall of bars. */
type Selection = { kind: "class" | "tree"; id: string }

const UNFINISHED = new Set(["available", "active", "tracked"])

function BackLink({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className="hud-label flex items-center gap-1 mb-3 text-xs text-[var(--c-text-muted)] hover:text-[var(--c-accent)] cursor-pointer bg-transparent border-none p-0"
    >
      <ChevronLeftIcon className="w-4 h-4" />
      {label}
    </button>
  )
}

/** A row that drills one layer deeper. */
function DrillRow({
  title,
  level,
  into,
  next,
  meta,
  onClick,
}: {
  title: string
  level: number
  into: number
  next: number
  meta?: string
  onClick: () => void
}) {
  return (
    <button
      onClick={onClick}
      className="w-full text-left bg-transparent border-none p-0 cursor-pointer group/row"
    >
      <div className="flex items-center justify-between gap-2 py-1">
        <span className="text-sm text-[var(--c-text-primary)] truncate group-hover/row:text-[var(--c-accent)]">
          {title}
          <LevelChip level={level} />
        </span>
        <span className="flex items-center gap-2 shrink-0">
          {meta && <span className="text-xs text-[var(--c-text-dim)]">{meta}</span>}
          <XpCount into={into} next={next} />
          <ChevronRightIcon className="w-4 h-4 text-[var(--c-text-dim)] group-hover/row:text-[var(--c-accent)]" />
        </span>
      </div>
      <XpBar into={into} next={next} height={4} />
    </button>
  )
}

function SkillRow({ skill }: { skill: Skill }) {
  return (
    <div className="py-1.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm text-[var(--c-text-primary)] truncate">
          {skill.title}
          <LevelChip level={skill.level} />
        </span>
        <XpCount into={skill.xpIntoLevel} next={skill.xpForNextLevel} />
      </div>
      <XpBar into={skill.xpIntoLevel} next={skill.xpForNextLevel} height={4} />
    </div>
  )
}

/** Unfinished quests and tasks carrying XP for any of these skills — what you'd
 *  actually go do to move the bars above. */
function RewardingItems({ skills }: { skills: Skill[] }) {
  const { data } = useActiveActionables()
  const skillKey = skills.map((s) => s.id).sort().join(",")
  const titles = useMemo(
    () => new Map(skills.map((s) => [s.id, s.title])),
    // Titles only matter per skill set, which skillKey already identifies.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [skillKey]
  )

  const matches = useMemo(() => {
    const ids = new Set(skillKey ? skillKey.split(",") : [])
    function lines(item: Quest | Task): string[] {
      return (item.rewards ?? [])
        .filter((r) => r.skillId && ids.has(r.skillId))
        .map((r) => `+${r.amount} XP to ${titles.get(r.skillId!) ?? "skill"}`)
    }
    function collect(items: (Quest | Task)[], kind: string) {
      return items
        .filter((item) => UNFINISHED.has(item.status) && !item.archived)
        .map((item) => ({ id: item.id, title: item.title, kind, lines: lines(item) }))
        .filter((entry) => entry.lines.length > 0)
    }
    return [...collect(data?.quests ?? [], "Quest"), ...collect(data?.tasks ?? [], "Task")]
  }, [data, skillKey, titles])

  return (
    <div className="hud-panel hud-clip">
      <div className="hud-panel-header">Earning this XP</div>
      <div className="p-3">
        {matches.length === 0 ? (
          <div className="text-xs text-[var(--c-text-dim)]">
            Nothing open right now rewards {skills.length === 1 ? "this skill" : "these skills"}.
          </div>
        ) : (
          matches.map((entry, i) => (
            <div
              key={entry.id}
              className={`flex items-start justify-between gap-3 py-1.5 ${
                i > 0 ? "border-t border-[var(--c-border-light)]" : ""
              }`}
            >
              <span className="text-sm text-[var(--c-text-primary)] min-w-0">
                <span className="hud-label text-[0.6rem] text-[var(--c-text-dim)] mr-1.5">
                  {entry.kind}
                </span>
                {entry.title}
              </span>
              <span className="text-xs text-[var(--c-accent)] text-right shrink-0">
                {entry.lines.map((line) => (
                  <div key={line}>{line}</div>
                ))}
              </span>
            </div>
          ))
        )}
      </div>
    </div>
  )
}

function ClassCard({
  characterClass,
  onOpenClass,
  onOpenTree,
}: {
  characterClass: CharacterClass
  onOpenClass: () => void
  onOpenTree: (treeId: string) => void
}) {
  const locked = characterClass.unlockedAt === null

  return (
    <div className={`hud-panel hud-frame hud-clip ${locked ? "opacity-50" : ""}`}>
      <button
        onClick={locked ? undefined : onOpenClass}
        disabled={locked}
        className="hud-panel-header justify-between w-full border-none cursor-pointer disabled:cursor-default"
      >
        <span className="flex items-center gap-1.5">
          {locked && <LockClosedIcon className="w-3.5 h-3.5" />}
          {characterClass.title}
        </span>
        <span className="flex items-center gap-2 tracking-normal normal-case text-[var(--c-text-muted)]">
          {locked ? "Locked" : `LV ${characterClass.level}`}
          {!locked && <ChevronRightIcon className="w-4 h-4" />}
        </span>
      </button>

      <div className="p-3 flex flex-col gap-2">
        {locked ? (
          <div className="text-xs text-[var(--c-text-dim)]">
            {characterClass.text || "Not yet unlocked."}
          </div>
        ) : (
          <>
            <XpBar
              into={characterClass.xpIntoLevel}
              next={characterClass.xpForNextLevel}
              height={8}
            />
            {characterClass.skillTrees.length === 0 ? (
              <div className="text-xs text-[var(--c-text-dim)]">no skill trees yet</div>
            ) : (
              characterClass.skillTrees.map((tree) => (
                <DrillRow
                  key={tree.id}
                  title={tree.title}
                  level={tree.level}
                  into={tree.xpIntoLevel}
                  next={tree.xpForNextLevel}
                  meta={`${tree.skills.length} skill${tree.skills.length === 1 ? "" : "s"}`}
                  onClick={() => onOpenTree(tree.id)}
                />
              ))
            )}
          </>
        )}
      </div>
    </div>
  )
}

function ClassView({
  characterClass,
  onOpenTree,
  onBack,
}: {
  characterClass: CharacterClass
  onOpenTree: (treeId: string) => void
  onBack: () => void
}) {
  const skills = characterClass.skillTrees.flatMap((t) => t.skills)

  return (
    <div>
      <BackLink label="All classes" onClick={onBack} />
      <div className="grid gap-4">
        <div className="hud-panel hud-frame hud-clip">
          <div className="hud-panel-header justify-between">
            <span>{characterClass.title}</span>
            <span className="tracking-normal normal-case text-[var(--c-text-muted)]">
              {characterClass.totalXp} XP total
            </span>
          </div>
          <div className="p-4 flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-2xl font-bold text-[var(--c-accent)]">
                LV {characterClass.level}
              </span>
              <XpCount
                into={characterClass.xpIntoLevel}
                next={characterClass.xpForNextLevel}
              />
            </div>
            <XpBar
              into={characterClass.xpIntoLevel}
              next={characterClass.xpForNextLevel}
              height={10}
            />
            {characterClass.text && (
              <div className="text-xs text-[var(--c-text-dim)]">{characterClass.text}</div>
            )}
          </div>
        </div>

        <div className="hud-panel hud-clip">
          <div className="hud-panel-header">Skill trees</div>
          <div className="p-3 flex flex-col gap-2">
            {characterClass.skillTrees.length === 0 ? (
              <div className="text-xs text-[var(--c-text-dim)]">no skill trees yet</div>
            ) : (
              characterClass.skillTrees.map((tree) => (
                <DrillRow
                  key={tree.id}
                  title={tree.title}
                  level={tree.level}
                  into={tree.xpIntoLevel}
                  next={tree.xpForNextLevel}
                  meta={`${tree.skills.length} skill${tree.skills.length === 1 ? "" : "s"}`}
                  onClick={() => onOpenTree(tree.id)}
                />
              ))
            )}
          </div>
        </div>

        <RewardingItems skills={skills} />
      </div>
    </div>
  )
}

function TreeView({
  tree,
  parent,
  onBack,
}: {
  tree: SkillTree
  parent: CharacterClass | undefined
  onBack: () => void
}) {
  return (
    <div>
      <BackLink label={parent ? parent.title : "All classes"} onClick={onBack} />
      <div className="grid gap-4">
        <div className="hud-panel hud-frame hud-clip">
          <div className="hud-panel-header justify-between">
            <span>{tree.title}</span>
            <span className="tracking-normal normal-case text-[var(--c-text-muted)]">
              {tree.totalXp} XP total
            </span>
          </div>
          <div className="p-4 flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-2xl font-bold text-[var(--c-accent)]">
                LV {tree.level}
              </span>
              <XpCount into={tree.xpIntoLevel} next={tree.xpForNextLevel} />
            </div>
            <XpBar into={tree.xpIntoLevel} next={tree.xpForNextLevel} height={10} />
            {tree.text && <div className="text-xs text-[var(--c-text-dim)]">{tree.text}</div>}
          </div>
        </div>

        <div className="hud-panel hud-clip">
          <div className="hud-panel-header">Skills</div>
          <div className="p-3">
            {tree.skills.length === 0 ? (
              <div className="text-xs text-[var(--c-text-dim)]">no skills yet</div>
            ) : (
              tree.skills.map((s) => <SkillRow key={s.id} skill={s} />)
            )}
          </div>
        </div>

        <RewardingItems skills={tree.skills} />
      </div>
    </div>
  )
}

export function CharacterPage({ energy }: { energy: Energy | null }) {
  const { data, isLoading, refetch } = useGamifications()
  const [selection, setSelection] = useState<Selection | null>(null)

  function getContext() {
    if (!data) return ""
    const lines = ["[Character sheet:"]
    for (const c of data.classes) {
      const state = c.unlockedAt === null ? "locked" : `level ${c.level}, ${c.totalXp} XP total`
      lines.push(`Class "${c.title}" — ${state}`)
      for (const t of c.skillTrees) {
        lines.push(`  Tree "${t.title}" — level ${t.level}, ${t.totalXp} XP`)
        for (const s of t.skills) lines.push(`    Skill "${s.title}" — level ${s.level}, ${s.xp} XP`)
      }
    }
    for (const t of data.orphanSkillTrees) {
      lines.push(`Tree (no class) "${t.title}" — level ${t.level}, ${t.totalXp} XP`)
      for (const s of t.skills) lines.push(`  Skill "${s.title}" — level ${s.level}, ${s.xp} XP`)
    }
    for (const s of data.orphanSkills) {
      lines.push(`Skill (no tree) "${s.title}" — level ${s.level}, ${s.xp} XP`)
    }
    lines.push("]")
    return lines.join("\n") + "\n"
  }

  if (isLoading || !data) return <div className="text-[var(--c-text-dim)]">Loading…</div>

  const selectedClass =
    selection?.kind === "class" ? data.classes.find((c) => c.id === selection.id) : undefined
  const selectedTree =
    selection?.kind === "tree"
      ? allSkillTrees(data).find((t) => t.id === selection.id)
      : undefined
  // A tree opened from inside a class goes back to that class, not all the way out.
  const treeParent = selectedTree?.characterClassId
    ? data.classes.find((c) => c.id === selectedTree.characterClassId)
    : undefined

  const empty =
    data.classes.length === 0 &&
    data.orphanSkillTrees.length === 0 &&
    data.orphanSkills.length === 0

  return (
    <div>
      {selectedClass ? (
        <ClassView
          characterClass={selectedClass}
          onOpenTree={(id) => setSelection({ kind: "tree", id })}
          onBack={() => setSelection(null)}
        />
      ) : selectedTree ? (
        <TreeView
          tree={selectedTree}
          parent={treeParent}
          onBack={() =>
            setSelection(treeParent ? { kind: "class", id: treeParent.id } : null)
          }
        />
      ) : (
        <div className="grid gap-4">
          {empty && (
            <div className="hud-panel hud-clip p-4 text-sm text-[var(--c-text-dim)]">
              No classes or skills yet. Ask the assistant below to set some up, or add them
              under Settings → Progress.
            </div>
          )}

          {data.classes.map((c) => (
            <ClassCard
              key={c.id}
              characterClass={c}
              onOpenClass={() => setSelection({ kind: "class", id: c.id })}
              onOpenTree={(id) => setSelection({ kind: "tree", id })}
            />
          ))}

          {data.orphanSkillTrees.length > 0 && (
            <div className="hud-panel hud-clip">
              <div className="hud-panel-header">Skill trees without a class</div>
              <div className="p-3 flex flex-col gap-2">
                {data.orphanSkillTrees.map((tree) => (
                  <DrillRow
                    key={tree.id}
                    title={tree.title}
                    level={tree.level}
                    into={tree.xpIntoLevel}
                    next={tree.xpForNextLevel}
                    meta={`${tree.skills.length} skill${tree.skills.length === 1 ? "" : "s"}`}
                    onClick={() => setSelection({ kind: "tree", id: tree.id })}
                  />
                ))}
              </div>
            </div>
          )}

          {data.orphanSkills.length > 0 && (
            <div className="hud-panel hud-clip">
              <div className="hud-panel-header">Skills without a tree</div>
              <div className="p-3">
                {data.orphanSkills.map((s) => (
                  <SkillRow key={s.id} skill={s} />
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      <AiChat mode="progress" energy={energy} getContext={getContext} onRefresh={refetch} />
    </div>
  )
}
