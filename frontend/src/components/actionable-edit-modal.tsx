import { useState } from "react";
import type { Task, Quest, QuestLine, StatusType, ContainerStatusType, LevelType } from "../queries/actionables";
import { useUpdateTask, useUpdateQuest, useUpdateQuestLine } from "../mutations/actionables";
import { Modal } from "./modal";

export type EditTarget =
  | { type: "task"; item: Task }
  | { type: "quest"; item: Quest }
  | { type: "questLine"; item: QuestLine };

const STATUS_OPTIONS: StatusType[] = ["available", "active", "tracked", "done", "evaluated"];
const LEVEL_OPTIONS: LevelType[] = ["low", "medium", "high"];

type Form = {
  title: string;
  text: string;
  status: StatusType;
  deadline: string;
  startTime: string;
  endTime: string;
  energy: LevelType | "";
  size: string;
  threatLevel: LevelType | "";
  questId: string;
  contextTags: string;
  questLineId: string;
  archived: boolean;
};

function toDateInput(iso?: string): string {
  return iso ? iso.slice(0, 10) : "";
}

// datetime-local inputs want "YYYY-MM-DDTHH:mm" in local time (not UTC slicing,
// which toDateInput uses for the date-only deadline field).
function toDateTimeLocalInput(iso?: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function toForm(target: EditTarget): Form {
  const item = target.item;
  return {
    title: item.title,
    text: item.text,
    status: item.status,
    deadline: toDateInput(item.deadline),
    startTime: toDateTimeLocalInput(item.startTime),
    endTime: target.type === "task" ? toDateTimeLocalInput(target.item.endTime) : "",
    energy: target.type === "task" ? (target.item.energy ?? "") : "",
    size: item.size != null ? String(item.size) : "",
    threatLevel: target.type === "quest" ? (target.item.threatLevel ?? "") : "",
    questId: target.type === "task" ? (target.item.questId ?? "") : "",
    contextTags: target.type === "task" ? (target.item.contextTags ?? []).join(", ") : "",
    questLineId: target.type === "quest" ? (target.item.questLineId ?? "") : "",
    archived: item.archived,
  };
}

function onMutationError(err: Error) {
  alert(`Request failed: ${err.message}`);
}

const inputCls = "w-full text-sm px-2 py-1 border border-[var(--c-input-border)] bg-[var(--c-input-bg)] text-[var(--c-text-primary)] hud-glow-focus";
const labelCls = "block font-mono text-xs uppercase tracking-wide text-[var(--c-text-muted)] mb-0.5 mt-2";

export function ActionableEditModal({ target, allQuests, allQuestLines, onClose }: {
  target: EditTarget;
  allQuests: Quest[];
  allQuestLines: QuestLine[];
  onClose: () => void;
}) {
  const [form, setForm] = useState<Form>(() => toForm(target));
  const updateTask = useUpdateTask();
  const updateQuest = useUpdateQuest();
  const updateQuestLine = useUpdateQuestLine();

  const pending = updateTask.isPending || updateQuest.isPending || updateQuestLine.isPending;

  function set<K extends keyof Form>(key: K, value: Form[K]) {
    setForm((f) => ({ ...f, [key]: value }));
  }

  function save() {
    if (!form.title.trim()) return;
    const common = {
      title: form.title.trim(),
      text: form.text,
      deadline: form.deadline || undefined,
      startTime: form.startTime || undefined,
      size: form.size === "" ? undefined : Number(form.size),
      archived: form.archived,
    };

    if (target.type === "task") {
      updateTask.mutate({
        taskId: target.item.id,
        ...common,
        status: form.status,
        endTime: form.endTime || undefined,
        energy: form.energy || undefined,
        questId: form.questId === "" ? null : form.questId,
        contextTags: form.contextTags.trim() === "" ? [] : form.contextTags.split(",").map((t) => t.trim()).filter(Boolean),
      }, { onSuccess: onClose, onError: onMutationError });
    } else if (target.type === "quest") {
      updateQuest.mutate({
        questId: target.item.id,
        ...common,
        status: form.status as ContainerStatusType,
        threatLevel: form.threatLevel || undefined,
        questLineId: form.questLineId === "" ? null : form.questLineId,
      }, { onSuccess: onClose, onError: onMutationError });
    } else {
      updateQuestLine.mutate({
        questLineId: target.item.id,
        ...common,
        status: form.status as ContainerStatusType,
      }, { onSuccess: onClose, onError: onMutationError });
    }
  }

  const title = target.type === "task" ? "Edit task" : target.type === "quest" ? "Edit quest" : "Edit questline";
  const statusOptions = target.type === "task" ? STATUS_OPTIONS : STATUS_OPTIONS.filter((s) => s !== "tracked");

  return (
    <Modal onClose={onClose}>
      <div className="font-mono font-bold text-sm mb-2 uppercase tracking-wide text-[var(--c-accent)]">{title}</div>

      <label className={labelCls}>Title</label>
      <input className={inputCls} value={form.title} onChange={(e) => set("title", e.target.value)} />

      <label className={labelCls}>Text</label>
      <textarea className={inputCls} rows={3} value={form.text} onChange={(e) => set("text", e.target.value)} />

      <div className="grid grid-cols-2 gap-2">
        <div>
          <label className={labelCls}>Status</label>
          <select className={inputCls} value={form.status} onChange={(e) => set("status", e.target.value as StatusType)}>
            {statusOptions.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </div>
        {target.type === "task" && (
          <div>
            <label className={labelCls}>Energy</label>
            <select className={inputCls} value={form.energy} onChange={(e) => set("energy", e.target.value as LevelType | "")}>
              <option value="">none</option>
              {LEVEL_OPTIONS.map((l) => <option key={l} value={l}>{l}</option>)}
            </select>
          </div>
        )}
        <div>
          <label className={labelCls}>Deadline</label>
          <input type="date" className={inputCls} value={form.deadline} onChange={(e) => set("deadline", e.target.value)} />
        </div>
        <div>
          <label className={labelCls}>Start time</label>
          <input type="datetime-local" className={inputCls} value={form.startTime} onChange={(e) => set("startTime", e.target.value)} />
        </div>
        {target.type === "task" && (
          <div>
            <label className={labelCls}>End time</label>
            <input type="datetime-local" className={inputCls} value={form.endTime} onChange={(e) => set("endTime", e.target.value)} />
          </div>
        )}
        <div>
          <label className={labelCls}>Size</label>
          <input className={inputCls} value={form.size} onChange={(e) => set("size", e.target.value)} />
        </div>
        {target.type === "quest" && (
          <div>
            <label className={labelCls}>Threat</label>
            <select className={inputCls} value={form.threatLevel} onChange={(e) => set("threatLevel", e.target.value as LevelType | "")}>
              <option value="">none</option>
              {LEVEL_OPTIONS.map((l) => <option key={l} value={l}>{l}</option>)}
            </select>
          </div>
        )}
      </div>

      {target.type === "task" && (
        <>
          <label className={labelCls}>Quest</label>
          <select className={inputCls} value={form.questId} onChange={(e) => set("questId", e.target.value)}>
            <option value="">None</option>
            {allQuests.map((q) => <option key={q.id} value={q.id}>{q.title}</option>)}
          </select>

          <label className={labelCls}>Context tags (comma separated)</label>
          <input className={inputCls} value={form.contextTags} onChange={(e) => set("contextTags", e.target.value)} />
        </>
      )}

      {target.type === "quest" && (
        <>
          <label className={labelCls}>Questline</label>
          <select className={inputCls} value={form.questLineId} onChange={(e) => set("questLineId", e.target.value)}>
            <option value="">None</option>
            {allQuestLines.map((ql) => <option key={ql.id} value={ql.id}>{ql.title}</option>)}
          </select>
        </>
      )}

      <label className="flex items-center gap-2 mt-3">
        <input
          type="checkbox"
          checked={form.archived}
          onChange={(e) => set("archived", e.target.checked)}
        />
        <span className="font-mono text-xs uppercase tracking-wide text-[var(--c-text-muted)]">
          Archived (hidden from lists, no reward impact)
        </span>
      </label>

      <div className="flex justify-end gap-2 mt-4">
        <button
          onClick={onClose}
          className="font-mono text-xs uppercase tracking-wider px-3 py-1.5 border border-[var(--c-border)] bg-[var(--c-bg-muted)] text-[var(--c-text-secondary)] hover:bg-[var(--c-bg-panel-raised)]"
        >
          Cancel
        </button>
        <button
          onClick={save}
          disabled={pending}
          className="font-mono text-xs uppercase tracking-wider px-3 py-1.5 bg-[var(--c-accent)] text-[var(--c-accent-text)] font-bold hover:bg-[var(--c-accent-hover)] disabled:opacity-50"
        >
          {pending ? "Saving…" : "Save"}
        </button>
      </div>
    </Modal>
  );
}
