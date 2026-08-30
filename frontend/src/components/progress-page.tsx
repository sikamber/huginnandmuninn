import { useState } from "react";
import type { Energy } from "./sidebar"
import { AiChat } from "./ai-chat"
import { allSkillTrees, useGamifications, type Resource } from "../queries/gamifications"
import { useSpendResource, useCreateClass, useCreateSkillTree, useUpdateSkillTree, useCreateSkill, useCreateResource, useUpdateResource } from "../mutations/gamifications"

// Config surface only — levels and XP are shown on the Character page.

function regenLabel(r: Resource): string | null {
  if (r.regenMode === "fixed")
    return `${r.regenRate > 0 ? "+" : ""}${r.regenRate}/day${r.defaultAmount != null ? ` → ${r.defaultAmount}` : ""}`;
  if (r.regenMode === "proportional")
    return `${Math.round(r.regenRate * 100)}%/day of gap → ${r.defaultAmount ?? 0}`;
  return null;
}

function onMutationError(err: Error) {
  alert(`Request failed: ${err.message}`);
}

type ResourceForm = {
  title: string
  amount: string
  maximum: string
  positive: boolean
  active: boolean
  resource_group: string
  regen_mode: Resource["regenMode"]
  regen_rate: string
  default_amount: string
}

const EMPTY_RESOURCE_FORM: ResourceForm = {
  title: "",
  amount: "0",
  maximum: "100",
  positive: true,
  active: true,
  resource_group: "",
  regen_mode: "none",
  regen_rate: "0",
  default_amount: "",
};

function resourceToForm(r: Resource): ResourceForm {
  return {
    title: r.title,
    amount: String(r.amount),
    maximum: String(r.maximum),
    positive: r.positive,
    active: r.active,
    resource_group: r.resourceGroup ?? "",
    regen_mode: r.regenMode,
    regen_rate: String(r.regenRate),
    default_amount: r.defaultAmount == null ? "" : String(r.defaultAmount),
  };
}

export function ProgressPage({ energy }: { energy: Energy | null }) {
  const { data, isLoading, isFetching, refetch } = useGamifications();
  const [newClass, setNewClass] = useState("");
  const [newTree, setNewTree] = useState("");
  const [newTreeClass, setNewTreeClass] = useState("");
  const [newSkill, setNewSkill] = useState("");
  const [newSkillTree, setNewSkillTree] = useState("");
  const [newResource, setNewResource] = useState<ResourceForm>(EMPTY_RESOURCE_FORM);
  const [editingResourceId, setEditingResourceId] = useState<string | null>(null);
  const [editResource, setEditResource] = useState<ResourceForm | null>(null);

  const spendResource = useSpendResource();
  const createClass = useCreateClass();
  const createSkillTree = useCreateSkillTree();
  const updateSkillTree = useUpdateSkillTree();
  const createSkill = useCreateSkill();
  const createResource = useCreateResource();
  const updateResource = useUpdateResource();

  function spend(r: Resource) {
    const raw = window.prompt(`Spend how much ${r.title}? (have ${r.amount})`);
    if (!raw) return;
    const amount = Number(raw);
    if (!Number.isFinite(amount) || amount <= 0) return;
    spendResource.mutate({ resourceId: r.id, amount }, { onError: onMutationError });
  }

  function addClass() {
    if (!newClass.trim()) return;
    createClass.mutate({ title: newClass.trim() }, { onError: onMutationError });
    setNewClass("");
  }

  function addTree() {
    if (!newTree.trim()) return;
    createSkillTree.mutate(
      { title: newTree.trim(), characterClassId: newTreeClass || null },
      { onError: onMutationError }
    );
    setNewTree("");
  }

  function reassignTree(skillTreeId: string, characterClassId: string) {
    updateSkillTree.mutate(
      { skillTreeId, characterClassId: characterClassId || null },
      { onError: onMutationError }
    );
  }

  function addSkill() {
    if (!newSkill.trim()) return;
    createSkill.mutate({ title: newSkill.trim(), skillTreeId: newSkillTree || null }, { onError: onMutationError });
    setNewSkill("");
  }

  function addResource() {
    if (!newResource.title.trim()) return;
    createResource.mutate({
      title: newResource.title.trim(),
      amount: Number(newResource.amount) || 0,
      maximum: Number(newResource.maximum) || 100,
      positive: newResource.positive,
      active: newResource.active,
      resourceGroup: newResource.resource_group.trim() || null,
      regenMode: newResource.regen_mode,
      regenRate: Number(newResource.regen_rate) || 0,
      defaultAmount: newResource.default_amount === "" ? null : Number(newResource.default_amount),
    }, { onError: onMutationError });
    setNewResource(EMPTY_RESOURCE_FORM);
  }

  function startEditResource(r: Resource) {
    setEditingResourceId(r.id);
    setEditResource(resourceToForm(r));
  }

  function cancelEditResource() {
    setEditingResourceId(null);
    setEditResource(null);
  }

  function saveEditResource() {
    if (!editingResourceId || !editResource || !editResource.title.trim()) return;
    updateResource.mutate({
      resourceId: editingResourceId,
      title: editResource.title.trim(),
      amount: Number(editResource.amount) || 0,
      maximum: Number(editResource.maximum) || 0,
      positive: editResource.positive,
      active: editResource.active,
      resourceGroup: editResource.resource_group.trim() || null,
      regenMode: editResource.regen_mode,
      regenRate: Number(editResource.regen_rate) || 0,
      defaultAmount: editResource.default_amount === "" ? null : Number(editResource.default_amount),
    }, {
      onSuccess: () => { setEditingResourceId(null); setEditResource(null); },
      onError: onMutationError,
    });
  }

  function getContext() {
    if (!data) return "";
    const lines = ["[Current setup:"];
    for (const c of data.classes) {
      lines.push(`Class "${c.title}"${c.unlockedAt === null ? " (locked)" : ""}`);
      for (const t of c.skillTrees) lines.push(`  Tree "${t.title}"`);
    }
    for (const t of data.orphanSkillTrees) lines.push(`Tree (no class) "${t.title}"`);
    for (const s of data.orphanSkills) lines.push(`Skill (no tree) "${s.title}"`);
    for (const r of data.resources) lines.push(`Resource "${r.title}": ${r.amount}${regenLabel(r) ? ` (${regenLabel(r)})` : ""}`);
    lines.push("]");
    return lines.join("\n") + "\n";
  }

  if (isLoading || !data) return <div style={{ color: "var(--c-text-dim)" }}>Loading…</div>;

  const trees = allSkillTrees(data);

  const inputStyle = { fontSize: "0.8rem", padding: "0.25rem 0.4rem", border: "1px solid var(--c-input-border)", background: "var(--c-input-bg)", color: "var(--c-text-primary)" };
  const btnStyle = { fontFamily: "var(--font-mono)", textTransform: "uppercase" as const, letterSpacing: "0.05em", fontSize: "0.75rem", padding: "0.25rem 0.6rem", background: "var(--c-accent)", color: "var(--c-accent-text)", fontWeight: 700, border: "none", cursor: "pointer" };
  const labelStyle = { fontSize: "0.75rem", color: "var(--c-text-muted)", display: "flex", alignItems: "center", gap: "0.25rem" };

  function resourceFormFields(form: ResourceForm, setForm: (f: ResourceForm) => void) {
    return (
      <>
        <input style={inputStyle} placeholder="title" value={form.title} onChange={e => setForm({ ...form, title: e.target.value })} />
        <input style={{ ...inputStyle, width: 60 }} placeholder="amount" value={form.amount} onChange={e => setForm({ ...form, amount: e.target.value })} />
        <input style={{ ...inputStyle, width: 60 }} placeholder="maximum" value={form.maximum} onChange={e => setForm({ ...form, maximum: e.target.value })} />
        <input style={{ ...inputStyle, width: 100 }} placeholder="group (optional)" value={form.resource_group} onChange={e => setForm({ ...form, resource_group: e.target.value })} />
        <label style={labelStyle}>
          <input type="checkbox" checked={form.positive} onChange={e => setForm({ ...form, positive: e.target.checked })} />
          positive
        </label>
        <label style={labelStyle}>
          <input type="checkbox" checked={form.active} onChange={e => setForm({ ...form, active: e.target.checked })} />
          active
        </label>
        <select style={inputStyle} value={form.regen_mode} onChange={e => setForm({ ...form, regen_mode: e.target.value as ResourceForm["regen_mode"] })}>
          <option value="none">no regen</option>
          <option value="fixed">fixed/day</option>
          <option value="proportional">proportional/day</option>
        </select>
        {form.regen_mode !== "none" && (
          <>
            <input style={{ ...inputStyle, width: 60 }} placeholder="rate" value={form.regen_rate} onChange={e => setForm({ ...form, regen_rate: e.target.value })} />
            <input style={{ ...inputStyle, width: 60 }} placeholder="default" value={form.default_amount} onChange={e => setForm({ ...form, default_amount: e.target.value })} />
          </>
        )}
      </>
    );
  }

  function resourceRow(r: Resource, i: number) {
    if (editingResourceId === r.id && editResource) {
      return (
        <div key={r.id} style={{ display: "flex", gap: "0.4rem", flexWrap: "wrap", alignItems: "center", padding: "0.4rem 0", borderTop: i > 0 ? "1px solid var(--c-border-light)" : undefined }}>
          {resourceFormFields(editResource, setEditResource as (f: ResourceForm) => void)}
          <button style={btnStyle} onClick={saveEditResource}>Save</button>
          <button style={{ ...btnStyle, background: "var(--c-bg-muted)", color: "var(--c-text-secondary)", border: "1px solid var(--c-border)" }} onClick={cancelEditResource}>Cancel</button>
        </div>
      );
    }
    return (
      <div key={r.id} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "0.5rem", flexWrap: "wrap", padding: "0.4rem 0", borderTop: i > 0 ? "1px solid var(--c-border-light)" : undefined, opacity: r.active ? 1 : 0.5 }}>
        <span style={{ fontSize: "0.9rem", color: "var(--c-text-primary)" }}>
          {r.title}
          <span style={{ fontWeight: 700, marginLeft: "0.4rem" }}>{Math.round(r.amount * 10) / 10} / {Math.round(r.maximum * 10) / 10}</span>
          {!r.positive && <span style={{ fontSize: "0.7rem", color: "var(--c-text-dim)", marginLeft: "0.4rem" }}>(negative)</span>}
          {r.resourceGroup && <span style={{ fontSize: "0.7rem", color: "var(--c-text-dim)", marginLeft: "0.4rem" }}>[{r.resourceGroup}]</span>}
          {!r.active && <span style={{ fontSize: "0.7rem", color: "var(--c-text-dim)", marginLeft: "0.4rem" }}>(inactive)</span>}
          {regenLabel(r) && (
            <span style={{ fontSize: "0.7rem", color: "var(--c-text-dim)", marginLeft: "0.4rem" }}>{regenLabel(r)}</span>
          )}
        </span>
        <span style={{ display: "flex", gap: "0.4rem", flexShrink: 0 }}>
          <button onClick={() => startEditResource(r)} style={{ ...btnStyle, background: "var(--c-bg-muted)", color: "var(--c-text-secondary)", border: "1px solid var(--c-border)" }}>Edit</button>
          <button onClick={() => spend(r)} style={{ ...btnStyle, background: "var(--c-success)" }}>Spend</button>
        </span>
      </div>
    );
  }

  return (
    <div>
      <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: "0.75rem" }}>
        <button onClick={() => refetch()} style={{ fontFamily: "var(--font-mono)", fontSize: "0.7rem", textTransform: "uppercase", letterSpacing: "0.05em", padding: "0.3rem 0.7rem", background: "var(--c-bg-muted)", color: "var(--c-text-secondary)", border: "1px solid var(--c-border)", cursor: "pointer" }}>
          {isFetching ? "Refreshing…" : "Refresh"}
        </button>
      </div>

      <div style={{ display: "grid", gap: "1rem" }}>
        <div className="hud-panel hud-clip" style={{ padding: "1rem" }}>
          <div style={{ fontWeight: 700, fontSize: "0.95rem", marginBottom: "0.5rem", color: "var(--c-text-primary)" }}>Structure</div>
          <div style={{ fontSize: "0.75rem", color: "var(--c-text-dim)", marginBottom: "0.6rem" }}>
            Levels and XP live on the Character page. This is where the hierarchy is wired up.
          </div>
          {trees.length === 0
            ? <div style={{ color: "var(--c-text-dim)", fontSize: "0.8rem" }}>no skill trees yet</div>
            : trees.map((tree, i) => (
              <div key={tree.id} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "0.5rem", flexWrap: "wrap", padding: "0.4rem 0", borderTop: i > 0 ? "1px solid var(--c-border-light)" : undefined }}>
                <span style={{ fontSize: "0.9rem", color: "var(--c-text-primary)" }}>
                  {tree.title}
                  <span style={{ fontSize: "0.7rem", color: "var(--c-text-dim)", marginLeft: "0.4rem" }}>
                    {tree.skills.length} skill{tree.skills.length === 1 ? "" : "s"}
                  </span>
                </span>
                <select
                  style={inputStyle}
                  value={tree.characterClassId ?? ""}
                  onChange={e => reassignTree(tree.id, e.target.value)}
                >
                  <option value="">no class</option>
                  {data.classes.map(c => <option key={c.id} value={c.id}>{c.title}</option>)}
                </select>
              </div>
            ))}
        </div>

        <div className="hud-panel hud-clip" style={{ padding: "1rem" }}>
          <div style={{ fontWeight: 700, fontSize: "0.95rem", marginBottom: "0.5rem", color: "var(--c-text-primary)" }}>Resources</div>
          {data.resources.length === 0
            ? <div style={{ color: "var(--c-text-dim)", fontSize: "0.8rem" }}>no resources yet</div>
            : data.resources.map((r, i) => resourceRow(r, i))}
        </div>

        {/* rough create forms — placeholder until the real config UI */}
        <div style={{ border: "1px dashed var(--c-border)", padding: "1rem" }}>
          <div style={{ fontWeight: 700, fontSize: "0.85rem", marginBottom: "0.6rem", color: "var(--c-text-muted)" }}>Add (POC)</div>
          <div style={{ display: "flex", gap: "0.4rem", marginBottom: "0.5rem", flexWrap: "wrap" }}>
            <input style={inputStyle} placeholder="New class" value={newClass} onChange={e => setNewClass(e.target.value)} />
            <button style={btnStyle} onClick={addClass}>Add class</button>
          </div>
          <div style={{ display: "flex", gap: "0.4rem", marginBottom: "0.5rem", flexWrap: "wrap" }}>
            <input style={inputStyle} placeholder="New skill tree" value={newTree} onChange={e => setNewTree(e.target.value)} />
            <select style={inputStyle} value={newTreeClass} onChange={e => setNewTreeClass(e.target.value)}>
              <option value="">no class</option>
              {data.classes.map(c => <option key={c.id} value={c.id}>{c.title}</option>)}
            </select>
            <button style={btnStyle} onClick={addTree}>Add tree</button>
          </div>
          <div style={{ display: "flex", gap: "0.4rem", marginBottom: "0.5rem", flexWrap: "wrap" }}>
            <input style={inputStyle} placeholder="New skill" value={newSkill} onChange={e => setNewSkill(e.target.value)} />
            <select style={inputStyle} value={newSkillTree} onChange={e => setNewSkillTree(e.target.value)}>
              <option value="">no tree</option>
              {trees.map(t => <option key={t.id} value={t.id}>{t.title}</option>)}
            </select>
            <button style={btnStyle} onClick={addSkill}>Add skill</button>
          </div>
          <div style={{ display: "flex", gap: "0.4rem", flexWrap: "wrap", alignItems: "center" }}>
            {resourceFormFields(newResource, setNewResource)}
            <button style={btnStyle} onClick={addResource}>Add resource</button>
          </div>
        </div>
      </div>

      <AiChat mode="progress" energy={energy} getContext={getContext} onRefresh={refetch} />
    </div>
  );
}
