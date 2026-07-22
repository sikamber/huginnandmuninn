import { useState, useEffect } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { ReactQueryDevtools } from "@tanstack/react-query-devtools"
import type { Mode, Energy } from "./components/sidebar"
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import Sidebar from "./components/sidebar";
import { AiChat } from "./components/ai-chat";
import { SettingsPage } from "./components/settings-page";
import { TrackedTasks } from "./components/tracked-tasks";
import { ContextTasks } from "./components/context-tasks";
import { ResourceOverview } from "./components/resource-overview";
import { QuestLogPage } from "./components/quest-log-page";
import { AvailableQuestsPage } from "./components/available-quests-page";
import { RewardToastProvider } from "./components/reward-toast";


// interface TaskData {
//   id: string;
//   title: string;
//   threat_level: "high" | "medium" | "low";
//   energy?: string;
//   due_days?: number;
// }

// interface QuestData {
//   id: string;
//   title: string;
//   status: string;
//   tasks: TaskData[];
// }

// interface QuestLineData {
//   id: string;
//   title: string;
//   quests: QuestData[];
// }

// interface QuestOverviewData {
//   quest_lines: QuestLineData[];
//   standalone_quests: QuestData[];
//   questless_tasks: TaskData[];
//   hidden: number;
//   deferred: number;
// }

// interface DashboardGroup {
//   tag: string;
//   tasks: TaskData[];
// }

interface ReviewSubItem {
  id: string;
  title: string;
  status: string;
}

interface GMNote {
  id: string;
  title: string;
  text: string;
  trigger_type?: string | null;
  note_type?: string | null;
  trigger_date?: string | null;
}

interface InboxItem {
  id: string;
  text: string;
  status: string;
}

interface InboxState {
  item: InboxItem | null;
  count: number;
}

interface ReviewItem {
  id: string;
  type: "task" | "quest" | "quest_line";
  title: string;
  text?: string;
  status: string;
  user_review_text?: string;
  last_user_review: string;
  gm_notes: GMNote[];
  tasks?: ReviewSubItem[];
  quests?: ReviewSubItem[];
}

interface ReviewState {
  item: ReviewItem | null;
  count: number;
}

// ---- Chip helpers ----------------------------------------------------------

// function TaskRow({ t }: { t: TaskData }) {
//   return (
//     <div style={{ display: "flex", alignItems: "center", padding: "0.25rem 0", flexWrap: "wrap" }}>
//       <span style={{ fontSize: "0.9rem", color: "var(--c-text-primary)" }}>{t.title}</span>
//       <ThreatChip level={t.threat_level} />
//       {t.energy && <Battery level={t.energy} />}
//       {t.due_days != null && <DueChip days={t.due_days} />}
//     </div>
//   );
// }
//
// function QuestBlock({ q }: { q: QuestData }) {
//   return (
//     <div style={{ marginBottom: "0.75rem" }}>
//       <div style={{ fontWeight: 600, fontSize: "0.85rem", color: "var(--c-text-secondary)", marginBottom: "0.25rem" }}>{q.title}</div>
//       {q.tasks.length === 0
//         ? <div style={{ color: "var(--c-text-dim)", fontSize: "0.8rem", paddingLeft: "0.75rem" }}>no tasks</div>
//         : q.tasks.map(t => <div key={t.id} style={{ paddingLeft: "0.75rem" }}><TaskRow t={t} /></div>)
//       }
//     </div>
//   );
// }
//
// function QuestOverview({ data }: { data: QuestOverviewData }) {
//   const empty = data.quest_lines.length === 0 && data.standalone_quests.length === 0 && data.questless_tasks.length === 0;
//
//   return (
//     <div style={{ fontSize: "0.9rem" }}>
//       {empty && <div style={{ color: "var(--c-text-muted)" }}>No quests in this view.</div>}
//
//       {data.quest_lines.map(ql => (
//         <div key={ql.id} style={{ marginBottom: "1.25rem" }}>
//           <div style={{ fontWeight: 700, fontSize: "0.95rem", marginBottom: "0.5rem", borderBottom: "1px solid var(--c-border)", paddingBottom: "0.2rem", color: "var(--c-text-primary)" }}>{ql.title}</div>
//           {ql.quests.length === 0
//             ? <div style={{ color: "var(--c-text-dim)", fontSize: "0.8rem" }}>no active quests</div>
//             : ql.quests.map(q => <QuestBlock key={q.id} q={q} />)
//           }
//         </div>
//       ))}
//
//       {data.standalone_quests.map(q => (
//         <div key={q.id} style={{ marginBottom: "1.25rem" }}>
//           <QuestBlock q={q} />
//         </div>
//       ))}
//
//       {data.questless_tasks.length > 0 && (
//         <div style={{ marginBottom: "1.25rem" }}>
//           <div style={{ fontWeight: 700, fontSize: "0.95rem", marginBottom: "0.5rem", borderBottom: "1px solid var(--c-border)", paddingBottom: "0.2rem", color: "var(--c-text-primary)" }}>Unassigned tasks</div>
//           {data.questless_tasks.map(t => <TaskRow key={t.id} t={t} />)}
//         </div>
//       )}
//
//       {(data.hidden > 0 || data.deferred > 0) && (
//         <div style={{ color: "var(--c-text-dim)", fontSize: "0.75rem", marginTop: "0.5rem" }}>
//           {[data.hidden > 0 && `${data.hidden} hidden by energy filter`, data.deferred > 0 && `${data.deferred} deferred`].filter(Boolean).join(", ")}
//         </div>
//       )}
//     </div>
//   );
// }

// ---- Inbox -----------------------------------------------------------------


function InboxPage(_pageProps: PageProps) {
  const [content, setContent] = useState("");
  const [dropStatus, setDropStatus] = useState<"idle" | "saving" | "saved">("idle");
  const [state, setState] = useState<InboxState | null>(null);
  const [acting, setActing] = useState(false);

  async function load() {
    const data = await fetch("/inbox/next").then(r => r.json());
    setState(data);
  }

  useEffect(() => { load(); }, []);

  async function drop() {
    if (!content.trim() || dropStatus === "saving") return;
    setDropStatus("saving");
    await fetch("/inbox", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: content }),
    });
    setContent("");
    setDropStatus("saved");
    setTimeout(() => setDropStatus("idle"), 2000);
    load();
  }

  async function advance(action: "processed" | "deferred") {
    if (!state?.item || acting) return;
    setActing(true);
    const data = await fetch("/inbox/advance", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ item_id: state.item.id, action }),
    }).then(r => r.json());
    setState(data);
    setActing(false);
  }

  const item = state?.item ?? null;
  const count = state?.count ?? 0;

  function getContext() {
    if (!item) return "";
    return `[Processing inbox item: "${item.text}"]\n`;
  }

  return (
    <div>
      <textarea
        style={{ width: "100%", height: 120, fontSize: "1rem", padding: "0.5rem", boxSizing: "border-box", background: "var(--c-input-bg)", color: "var(--c-text-primary)", border: "1px solid var(--c-input-border)", borderRadius: 4 }}
        value={content}
        onChange={(e) => setContent(e.target.value)}
        onKeyDown={(e) => e.key === "Enter" && e.ctrlKey && drop()}
        placeholder="What's on your mind? No AI, just capture."
        autoFocus
      />
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: "0.5rem", marginBottom: "1.5rem" }}>
        <span style={{ color: "var(--c-text-dim)", fontSize: "0.8rem" }}>Ctrl+Enter to drop</span>
        <button onClick={drop} disabled={dropStatus === "saving"}>
          {dropStatus === "saved" ? "Dropped" : dropStatus === "saving" ? "..." : "Drop"}
        </button>
      </div>

      <div style={{ display: "flex", alignItems: "center", gap: "1rem", marginBottom: "1rem", padding: "0.6rem 0.9rem", background: "var(--c-bg-subtle)", border: "1px solid var(--c-border)", borderRadius: 8, fontSize: "0.85rem", color: "var(--c-text-muted)" }}>
        <span><strong style={{ color: count > 0 ? "var(--c-text-primary)" : undefined }}>{count}</strong> to process</span>
        <button onClick={load} style={{ marginLeft: "auto", fontSize: "0.8rem", padding: "0.1rem 0.5rem", cursor: "pointer" }}>↺ Refresh</button>
      </div>

      {!state ? (
        <div style={{ color: "var(--c-text-dim)" }}>Loading…</div>
      ) : !item ? (
        <div style={{ color: "var(--c-text-muted)", fontSize: "0.9rem", padding: "1.5rem 0" }}>Inbox clear.</div>
      ) : (
        <div style={{ border: "1px solid var(--c-border)", borderRadius: 8, padding: "1rem", marginBottom: "0.25rem", background: "var(--c-bg-card)" }}>
          <div style={{ fontSize: "0.9rem", color: "var(--c-text-primary)", marginBottom: "0.75rem" }}>
            <Markdown remarkPlugins={[remarkGfm]}>{item.text}</Markdown>
          </div>
          <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap" }}>
            <button onClick={() => advance("processed")} disabled={acting} style={{ padding: "0.3rem 0.75rem", background: "#0070f3", color: "white", border: "none", borderRadius: 5, cursor: "pointer", fontSize: "0.85rem" }}>Mark processed</button>
            <button onClick={() => advance("deferred")} disabled={acting} style={{ padding: "0.3rem 0.75rem", background: "var(--c-bg-muted)", color: "var(--c-text-secondary)", border: "1px solid var(--c-border)", borderRadius: 5, cursor: "pointer", fontSize: "0.85rem" }}>Defer</button>
          </div>
        </div>
      )}

      <AiChat key={item?.id ?? "empty"} mode="inbox" energy={null} getContext={getContext} />
    </div>
  );
}

// ---- Review ----------------------------------------------------------------

const TYPE_LABEL: Record<string, string> = {
  task: "Task",
  quest: "Quest",
  quest_line: "Quest Line",
};

function ReviewPage({ energy }: { energy: Energy | null }) {
  const [state, setState] = useState<ReviewState | null>(null);
  const [acting, setActing] = useState(false);

  async function load() {
    const data = await fetch("/review/next").then(r => r.json());
    setState(data);
  }

  useEffect(() => { load(); }, []);

  async function advance(action: "mark" | "defer" | "done") {
    if (!state?.item || acting) return;
    setActing(true);
    const { id, type } = state.item;
    const data = await fetch("/review/advance", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ item_id: id, item_type: type, action }),
    }).then(r => r.json());
    setState(data);
    setActing(false);
  }

  if (!state) return <div style={{ color: "var(--c-text-dim)" }}>Loading…</div>;

  const { item, count } = state;

  function getContext() {
    if (!item) return "";
    const notes = item.gm_notes
      .map(n => `- ${n.title}${n.text ? `: ${n.text}` : ""}${n.trigger_date ? ` (due ${n.trigger_date})` : ""}`)
      .join("\n");
    return `[Reviewing ${TYPE_LABEL[item.type]}: "${item.title}". Status: ${item.status}. Text: ${item.text || "none"}. Review note: ${item.user_review_text ?? "none"}.${notes ? `\nGM notes:\n${notes}` : ""}]\n`;
  }

  return (
    <div>
      <div style={{ display: "flex", gap: "1rem", marginBottom: "1rem", padding: "0.6rem 0.9rem", background: "var(--c-bg-subtle)", border: "1px solid var(--c-border)", borderRadius: 8, fontSize: "0.85rem", color: "var(--c-text-muted)" }}>
        <span><strong style={{ color: count > 0 ? "var(--c-text-primary)" : undefined }}>{count}</strong> to review</span>
        <button onClick={load} style={{ marginLeft: "auto", fontSize: "0.8rem", padding: "0.1rem 0.5rem", cursor: "pointer" }}>↺ Refresh</button>
      </div>

      {!item ? (
        <div style={{ color: "var(--c-text-muted)", fontSize: "0.9rem", padding: "1.5rem 0" }}>All caught up — nothing needs review.</div>
      ) : (
        <div style={{ border: "1px solid var(--c-border)", borderRadius: 8, padding: "1rem", marginBottom: "0.25rem", background: "var(--c-bg-card)" }}>
          <div style={{ display: "flex", gap: "0.5rem", alignItems: "center", marginBottom: "0.75rem", flexWrap: "wrap" }}>
            <span style={{ fontSize: "0.7rem", fontWeight: 700, padding: "0.15rem 0.5rem", borderRadius: 4, background: "var(--c-badge-bg)", color: "var(--c-badge-color)", textTransform: "uppercase", letterSpacing: "0.05em" }}>
              {TYPE_LABEL[item.type]}
            </span>
          </div>

          <div style={{ fontWeight: 700, fontSize: "1rem", marginBottom: "0.5rem", color: "var(--c-text-primary)" }}>{item.title}</div>
          {item.text && (
            <div style={{ fontSize: "0.875rem", color: "var(--c-text-secondary)", marginBottom: "0.4rem" }}>{item.text}</div>
          )}

          {item.user_review_text && (
            <div style={{ fontSize: "0.85rem", color: "var(--c-review-note-color)", background: "var(--c-review-note-bg)", padding: "0.3rem 0.5rem", borderRadius: 4, marginBottom: "0.4rem" }}>
              Review note: {item.user_review_text}
            </div>
          )}
          <div style={{ fontSize: "0.75rem", color: "var(--c-text-dim)", marginBottom: "0.5rem" }}>
            Last reviewed: {item.last_user_review.split(" ")[0]}
          </div>

          {item.gm_notes.length > 0 && (
            <div style={{ marginBottom: "0.5rem" }}>
              <div style={{ fontSize: "0.75rem", fontWeight: 600, color: "var(--c-text-muted)", marginBottom: "0.25rem" }}>GM NOTES</div>
              {item.gm_notes.map(n => (
                <div key={n.id} style={{ fontSize: "0.85rem", color: "var(--c-text-secondary)", paddingLeft: "0.5rem", marginBottom: "0.15rem" }}>
                  • <strong>{n.title}</strong>{n.text ? `: ${n.text}` : ""} {n.trigger_date && <span style={{ color: "var(--c-text-dim)" }}>(due {n.trigger_date})</span>}
                </div>
              ))}
            </div>
          )}

          {item.tasks && item.tasks.length > 0 && (
            <div style={{ marginBottom: "0.5rem" }}>
              <div style={{ fontSize: "0.75rem", fontWeight: 600, color: "var(--c-text-muted)", marginBottom: "0.25rem" }}>TASKS</div>
              {item.tasks.map(t => (
                <div key={t.id} style={{ fontSize: "0.85rem", color: "var(--c-text-secondary)", paddingLeft: "0.5rem", marginBottom: "0.15rem" }}>
                  • {t.title} <span style={{ color: "var(--c-text-dim)" }}>({t.status})</span>
                </div>
              ))}
            </div>
          )}

          {item.quests && item.quests.length > 0 && (
            <div style={{ marginBottom: "0.5rem" }}>
              <div style={{ fontSize: "0.75rem", fontWeight: 600, color: "var(--c-text-muted)", marginBottom: "0.25rem" }}>QUESTS</div>
              {item.quests.map(q => (
                <div key={q.id} style={{ fontSize: "0.85rem", color: "var(--c-text-secondary)", paddingLeft: "0.5rem", marginBottom: "0.15rem" }}>
                  • {q.title} <span style={{ color: "var(--c-text-dim)" }}>({q.status})</span>
                </div>
              ))}
            </div>
          )}

          <div style={{ display: "flex", gap: "0.5rem", marginTop: "0.75rem", flexWrap: "wrap" }}>
            <button onClick={() => advance("mark")} disabled={acting} style={{ padding: "0.3rem 0.75rem", background: "#0070f3", color: "white", border: "none", borderRadius: 5, cursor: "pointer", fontSize: "0.85rem" }}>Mark reviewed</button>
            <button onClick={() => advance("defer")} disabled={acting} style={{ padding: "0.3rem 0.75rem", background: "var(--c-bg-muted)", color: "var(--c-text-secondary)", border: "1px solid var(--c-border)", borderRadius: 5, cursor: "pointer", fontSize: "0.85rem" }}>Defer 7d</button>
            {item.type === "task" && (
              <button onClick={() => advance("done")} disabled={acting} style={{ padding: "0.3rem 0.75rem", background: "#10b981", color: "white", border: "none", borderRadius: 5, cursor: "pointer", fontSize: "0.85rem" }}>Mark done</button>
            )}
          </div>
        </div>
      )}

      <AiChat key={item?.id ?? "empty"} mode="review" energy={energy} getContext={getContext} onRefresh={load} />
    </div>
  );
}

// ---- Dashboard -------------------------------------------------------------

// function Dashboard({ energy }: { energy: Energy | null }) {
//   const [groups, setGroups] = useState<DashboardGroup[]>([]);
//   const [loading, setLoading] = useState(true);
//
//   async function load() {
//     setLoading(true);
//     try {
//       const data = await fetch("/dashboard").then(r => r.json());
//       setGroups(data.groups ?? []);
//     } finally {
//       setLoading(false);
//     }
//   }
//
//   useEffect(() => { load(); }, []);
//
//   async function complete(taskId: string) {
//     await fetch(`/tasks/${taskId}/complete`, { method: "POST" });
//     setGroups(prev =>
//       prev
//         .map(g => ({ ...g, tasks: g.tasks.filter(t => t.id !== taskId) }))
//         .filter(g => g.tasks.length > 0)
//     );
//   }
//
//   function getContext() {
//     if (groups.length === 0) return "";
//     const lines = ["[Current dashboard:"];
//     for (const g of groups) {
//       lines.push(`Group "${g.tag}":`);
//       for (const t of g.tasks) lines.push(`  - ${t.title}`);
//     }
//     lines.push("]");
//     return lines.join("\n") + "\n";
//   }
//
//   return (
//     <div>
//       {loading && groups.length === 0 ? (
//         <div style={{ color: "var(--c-text-dim)" }}>Loading…</div>
//       ) : (
//         <>
//           <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: "0.75rem" }}>
//             <button onClick={load} style={{ fontSize: "0.8rem", padding: "0.2rem 0.6rem" }}>
//               {loading ? "Refreshing…" : "Refresh"}
//             </button>
//           </div>
//           {groups.length === 0 ? (
//             <div style={{ color: "var(--c-text-muted)", fontSize: "0.9rem" }}>
//               <p>No suggested tasks yet.</p>
//               <p style={{ marginTop: "0.5rem" }}>Ask the AI below to tag tasks for the dashboard — for example: "Tag some tasks for the dashboard based on what makes sense to do today."</p>
//             </div>
//           ) : (
//             <div style={{ display: "grid", gap: "1rem" }}>
//               {groups.map(g => (
//                 <div key={g.tag} style={{ border: "1px solid var(--c-border)", borderRadius: 8, padding: "1rem", background: "var(--c-bg-card)" }}>
//                   <div style={{ fontWeight: 700, fontSize: "0.95rem", marginBottom: "0.75rem", color: "var(--c-text-primary)" }}>
//                     {g.tag}
//                   </div>
//                   {g.tasks.map((t, i) => (
//                     <div
//                       key={t.id}
//                       style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "0.4rem 0", borderTop: i > 0 ? "1px solid var(--c-border-light)" : undefined }}
//                     >
//                       <div style={{ display: "flex", alignItems: "center", flex: 1, minWidth: 0, flexWrap: "wrap" }}>
//                         <span style={{ fontSize: "0.9rem", color: "var(--c-text-primary)" }}>{t.title}</span>
//                         <ThreatChip level={t.threat_level} />
//                         {t.energy && <Battery level={t.energy} />}
//                         {t.due_days != null && <DueChip days={t.due_days} />}
//                       </div>
//                       <button
//                         onClick={() => complete(t.id)}
//                         style={{ marginLeft: "0.75rem", padding: "0.2rem 0.6rem", fontSize: "0.8rem", background: "#10b981", color: "white", border: "none", borderRadius: 4, cursor: "pointer", flexShrink: 0 }}
//                       >
//                         Done
//                       </button>
//                     </div>
//                   ))}
//                 </div>
//               ))}
//             </div>
//           )}
//         </>
//       )}
//
//       <AiChat mode="dashboard" energy={energy} getContext={getContext} onRefresh={load} />
//     </div>
//   );
// }
//
// // ---- Quests ----------------------------------------------------------------
//
// type QuestStatusFilter = "tracked" | "active" | "available";
//
// const QUEST_STATUS_FILTERS: { id: QuestStatusFilter; label: string }[] = [
//   { id: "tracked", label: "Tracked" },
//   { id: "active", label: "Active" },
//   { id: "available", label: "Available" },
// ];
//
// function Quests({ energy }: { energy: Energy | null }) {
//   const [questData, setQuestData] = useState<QuestOverviewData | null>(null);
//   const [statusFilter, setStatusFilter] = useState<QuestStatusFilter>("tracked");
//
//   async function load() {
//     const params = new URLSearchParams({ status: statusFilter });
//     if (energy) params.set("energy", energy);
//     const data = await fetch(`/quests?${params}`).then(r => r.json());
//     setQuestData(data);
//   }
//
//   useEffect(() => { load(); }, [energy, statusFilter]);
//
//   function getContext() {
//     if (!questData) return "";
//     const lines = ["[Current quest overview:"];
//     for (const ql of questData.quest_lines) {
//       lines.push(`Quest Line: ${ql.title}`);
//       for (const q of ql.quests) {
//         lines.push(`  Quest: ${q.title} (${q.status})`);
//         for (const t of q.tasks) lines.push(`    Task: ${t.title}${t.threat_level === "high" ? " [HIGH]" : ""}`);
//       }
//     }
//     for (const q of questData.standalone_quests) {
//       lines.push(`Quest: ${q.title} (${q.status})`);
//       for (const t of q.tasks) lines.push(`  Task: ${t.title}`);
//     }
//     if (questData.questless_tasks.length > 0) {
//       lines.push("Unassigned tasks:");
//       for (const t of questData.questless_tasks) lines.push(`  - ${t.title}`);
//     }
//     lines.push("]");
//     return lines.join("\n") + "\n";
//   }
//
//   if (!questData) return <div style={{ color: "var(--c-text-dim)" }}>Loading…</div>;
//
//   return (
//     <div>
//       <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "0.75rem" }}>
//         <div style={{ display: "flex", gap: "0.25rem" }}>
//           {QUEST_STATUS_FILTERS.map(f => (
//             <button
//               key={f.id}
//               onClick={() => setStatusFilter(f.id)}
//               style={{
//                 padding: "0.25rem 0.6rem",
//                 fontSize: "0.8rem",
//                 background: statusFilter === f.id ? "#0070f3" : "var(--c-btn-inactive-bg)",
//                 color: statusFilter === f.id ? "white" : "var(--c-btn-inactive-text)",
//                 border: "none",
//                 borderRadius: 4,
//                 cursor: "pointer",
//               }}
//             >
//               {f.label}
//             </button>
//           ))}
//         </div>
//         <button onClick={load} style={{ fontSize: "0.8rem", padding: "0.2rem 0.6rem" }}>Refresh</button>
//       </div>
//       <QuestOverview data={questData} />
//       <AiChat mode="quests" energy={energy} getContext={getContext} onRefresh={load} />
//     </div>
//   );
// }

// ---- App shell -------------------------------------------------------------
//
export const MODES = [
  { id: "inbox", label: "Inbox", component: InboxPage },
  { id: "review", label: "Review", component: ReviewPage },
  //{ id: "quests", label: "Quests", component: Quests },
  { id: "quest-log", label: "Quest Log", component: QuestLogPage },
  { id: "available-quests", label: "Available Quests", component: AvailableQuestsPage },
  { id: "settings", label: "Settings", component: SettingsPage }
] as const

interface PageProps {
  energy: Energy | null
}

const queryClient = new QueryClient()

export default function App() {
  const [mode, setMode] = useState<Mode>("inbox");
  const [energy, setEnergy] = useState<Energy>("high");

  const pageProps: PageProps = { energy: energy }

  return (
    <QueryClientProvider client={queryClient}>
      <RewardToastProvider>
        <div className="flex min-h-screen bg-gray-900 text-gray-100">
          <Sidebar mode={mode} onModeChange={setMode} energy={energy} onToggleEnergy={setEnergy} />

          <div className="max-w-2xl mx-auto p-4 font-sans">
            {/* header */}
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1.5rem" }}>
              <h1 style={{ margin: 0, fontSize: "1.4rem", color: "var(--c-text-primary)" }}>Muninn</h1>
              <div style={{ display: "flex", gap: "0.75rem", alignItems: "center" }}>
              </div>
            </div>

            {MODES.map((m) => {
              const Component = m.component
              return (
                <div key={m.id} className={m.id === mode ? "" : "hidden"}><Component {...pageProps} /></div>
              )
            })}
          </div>
          <div className="flex flex-col">
            <TrackedTasks />
            <ContextTasks />
            <ResourceOverview />
          </div>
        </div>
        {import.meta.env.DEV && <ReactQueryDevtools />}
      </RewardToastProvider>
    </QueryClientProvider>
  );
}
