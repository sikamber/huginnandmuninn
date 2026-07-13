import { useState, useRef, useEffect } from "react";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";

type Mode = "inbox" | "review" | "quests" | "dashboard" | "progress" | "ai_calls";
type Energy = "low" | "medium" | "high";

interface TaskData {
  id: string;
  title: string;
  threat_level: "high" | "medium" | "low";
  energy?: string;
  due_days?: number;
}

interface QuestData {
  id: string;
  title: string;
  status: string;
  tasks: TaskData[];
}

interface QuestLineData {
  id: string;
  title: string;
  quests: QuestData[];
}

interface QuestOverviewData {
  quest_lines: QuestLineData[];
  standalone_quests: QuestData[];
  questless_tasks: TaskData[];
  hidden: number;
  deferred: number;
}

interface DashboardGroup {
  tag: string;
  tasks: TaskData[];
}

interface SkillData {
  id: string;
  title: string;
  text: string;
  xp: number;
  level: number;
  xp_into_level: number;
  xp_for_next_level: number;
}

interface SkillTreeData {
  id: string;
  title: string;
  text: string;
  total_xp: number;
  level: number;
  xp_into_level: number;
  xp_for_next_level: number;
  skills: SkillData[];
}

interface ResourceData {
  id: string;
  title: string;
  text: string;
  amount: number;
  regen_mode: "none" | "fixed" | "proportional";
  regen_rate: number;
  default_amount: number | null;
  last_regen_at: string | null;
}

interface GamificationData {
  skill_trees: SkillTreeData[];
  orphan_skills: SkillData[];
  resources: ResourceData[];
}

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

interface AiMessage {
  role: "user" | "assistant" | "tool";
  content: string;
  historyContent?: string;
}

const MODES: { id: Mode; label: string }[] = [
  { id: "inbox", label: "Inbox" },
  { id: "review", label: "Review" },
  { id: "quests", label: "Quests" },
  { id: "dashboard", label: "Dashboard" },
  { id: "progress", label: "Progress" },
  { id: "ai_calls", label: "AI Calls" },
];

const ENERGY_LEVELS: Energy[] = ["low", "medium", "high"];

// ---- Chip helpers ----------------------------------------------------------

function ThreatChip({ level }: { level: string }) {
  if (level === "high") return (
    <span style={{ fontSize: "0.7rem", padding: "0.1rem 0.4rem", borderRadius: 4, marginLeft: "0.3rem", background: "var(--c-chip-danger-bg)", color: "var(--c-chip-danger-text)", border: "1px solid var(--c-chip-danger-border)" }}>
      {level}
    </span>
  );
  if (level === "low") return (
    <span style={{ fontSize: "0.7rem", padding: "0.1rem 0.4rem", borderRadius: 4, marginLeft: "0.3rem", background: "var(--c-chip-success-bg)", color: "var(--c-chip-success-text)", border: "1px solid var(--c-chip-success-border)" }}>
      {level}
    </span>
  );
  return null;
}

const BATTERY_COLOR: Record<string, string> = {
  low:    "#3b82f6",
  medium: "#f59e0b",
  high:   "#ef4444",
};
const BATTERY_FILL: Record<string, number> = { low: 1, medium: 2, high: 3 };

function Battery({ level }: { level: string }) {
  const color = BATTERY_COLOR[level] ?? "#9ca3af";
  const filled = BATTERY_FILL[level] ?? 0;
  return (
    <span style={{ display: "inline-flex", alignItems: "center", marginLeft: "0.35rem", verticalAlign: "middle" }}>
      <span style={{ display: "inline-flex", alignItems: "center", border: `1.5px solid ${color}`, borderRadius: 3, padding: "2px 3px", gap: 2 }}>
        {[1, 2, 3].map(i => (
          <span key={i} style={{ width: 4, height: 9, borderRadius: 1, background: i <= filled ? color : "transparent", border: `1px solid ${color}` }} />
        ))}
      </span>
      <span style={{ width: 2, height: 5, background: color, borderRadius: "0 1px 1px 0" }} />
    </span>
  );
}

function DueChip({ days }: { days: number }) {
  const label = days < 0 ? `${Math.abs(days)}d overdue` : days === 0 ? "today" : `${days}d`;
  const [bg, text, border] = days <= 0
    ? ["var(--c-chip-danger-bg)", "var(--c-chip-danger-text)", "var(--c-chip-danger-border)"]
    : days <= 3
    ? ["var(--c-chip-warn-bg)", "var(--c-chip-warn-text)", "var(--c-chip-warn-border)"]
    : ["var(--c-chip-neutral-bg)", "var(--c-chip-neutral-text)", "var(--c-chip-neutral-border)"];
  return (
    <span style={{ fontSize: "0.7rem", padding: "0.1rem 0.4rem", borderRadius: 4, marginLeft: "0.3rem", background: bg, color: text, border: `1px solid ${border}` }}>
      {label}
    </span>
  );
}

function TaskRow({ t }: { t: TaskData }) {
  return (
    <div style={{ display: "flex", alignItems: "center", padding: "0.25rem 0", flexWrap: "wrap" }}>
      <span style={{ fontSize: "0.9rem", color: "var(--c-text-primary)" }}>{t.title}</span>
      <ThreatChip level={t.threat_level} />
      {t.energy && <Battery level={t.energy} />}
      {t.due_days != null && <DueChip days={t.due_days} />}
    </div>
  );
}

function QuestBlock({ q }: { q: QuestData }) {
  return (
    <div style={{ marginBottom: "0.75rem" }}>
      <div style={{ fontWeight: 600, fontSize: "0.85rem", color: "var(--c-text-secondary)", marginBottom: "0.25rem" }}>{q.title}</div>
      {q.tasks.length === 0
        ? <div style={{ color: "var(--c-text-dim)", fontSize: "0.8rem", paddingLeft: "0.75rem" }}>no tasks</div>
        : q.tasks.map(t => <div key={t.id} style={{ paddingLeft: "0.75rem" }}><TaskRow t={t} /></div>)
      }
    </div>
  );
}

function QuestOverview({ data }: { data: QuestOverviewData }) {
  const empty = data.quest_lines.length === 0 && data.standalone_quests.length === 0 && data.questless_tasks.length === 0;

  return (
    <div style={{ fontSize: "0.9rem" }}>
      {empty && <div style={{ color: "var(--c-text-muted)" }}>No quests in this view.</div>}

      {data.quest_lines.map(ql => (
        <div key={ql.id} style={{ marginBottom: "1.25rem" }}>
          <div style={{ fontWeight: 700, fontSize: "0.95rem", marginBottom: "0.5rem", borderBottom: "1px solid var(--c-border)", paddingBottom: "0.2rem", color: "var(--c-text-primary)" }}>{ql.title}</div>
          {ql.quests.length === 0
            ? <div style={{ color: "var(--c-text-dim)", fontSize: "0.8rem" }}>no active quests</div>
            : ql.quests.map(q => <QuestBlock key={q.id} q={q} />)
          }
        </div>
      ))}

      {data.standalone_quests.map(q => (
        <div key={q.id} style={{ marginBottom: "1.25rem" }}>
          <QuestBlock q={q} />
        </div>
      ))}

      {data.questless_tasks.length > 0 && (
        <div style={{ marginBottom: "1.25rem" }}>
          <div style={{ fontWeight: 700, fontSize: "0.95rem", marginBottom: "0.5rem", borderBottom: "1px solid var(--c-border)", paddingBottom: "0.2rem", color: "var(--c-text-primary)" }}>Unassigned tasks</div>
          {data.questless_tasks.map(t => <TaskRow key={t.id} t={t} />)}
        </div>
      )}

      {(data.hidden > 0 || data.deferred > 0) && (
        <div style={{ color: "var(--c-text-dim)", fontSize: "0.75rem", marginTop: "0.5rem" }}>
          {[data.hidden > 0 && `${data.hidden} hidden by energy filter`, data.deferred > 0 && `${data.deferred} deferred`].filter(Boolean).join(", ")}
        </div>
      )}
    </div>
  );
}

// ---- Shared AI chat --------------------------------------------------------

interface AiChatProps {
  mode: string;
  energy: Energy | null;
  getContext?: () => string;
  onRefresh?: () => void;
}

function AiChat({ mode, energy, getContext, onRefresh }: AiChatProps) {
  const [messages, setMessages] = useState<AiMessage[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: "smooth" }); }, [messages]);

  async function send(fresh: boolean) {
    const text = input.trim();
    if (!text || loading) return;
    setInput("");

    const isFirstInThread = fresh || messages.length === 0;
    const contextPrefix = isFirstInThread && getContext ? getContext() : "";
    const apiMessage = contextPrefix + text;

    const history = fresh
      ? []
      : messages.reduce<{ role: string; content: string }[]>((acc, m, i, arr) => {
          if (m.role === "tool") return acc;
          if (m.role === "assistant") {
            // Merge any preceding tool events into the assistant message for context
            const toolsBefore: string[] = [];
            for (let j = i - 1; j >= 0 && arr[j].role === "tool"; j--) {
              toolsBefore.unshift(arr[j].content);
            }
            const content = toolsBefore.length > 0
              ? `[Tool calls: ${toolsBefore.join("; ")}]\n\n${m.content}`
              : m.content;
            return [...acc, { role: m.role, content }];
          }
          return [...acc, { role: m.role, content: m.content }];
        }, []);

    if (fresh) setMessages([]);

    setMessages(prev => [...prev, { role: "user", content: text }]);
    setLoading(true);

    try {
      const { response, tool_events } = await fetch("/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: apiMessage, history, energy_level: energy, mode }),
      }).then(r => r.json());

      setMessages(prev => [
        ...prev,
        ...(tool_events ?? []).map((e: string) => ({ role: "tool" as const, content: e })),
        { role: "assistant", content: response },
      ]);
      if (tool_events?.length > 0) onRefresh?.();
    } finally {
      setLoading(false);
    }
  }

  const hasMessages = messages.length > 0;

  return (
    <div style={{ marginTop: "1.25rem", borderTop: "1px solid var(--c-border)", paddingTop: "1rem" }}>
      {hasMessages && (
        <div style={{ marginBottom: "0.75rem" }}>
          {messages.map((m, i) =>
            m.role === "tool" ? (
              <div key={i} style={{ marginBottom: "0.3rem" }}>
                <span style={{ display: "inline-block", padding: "0.2rem 0.6rem", borderRadius: 4, background: "var(--c-tool-bg)", color: "var(--c-tool-color)", fontSize: "0.78rem", fontFamily: "monospace", borderLeft: "3px solid var(--c-tool-border)" }}>
                  {m.content}
                </span>
              </div>
            ) : (
              <div key={i} style={{ marginBottom: "0.6rem", textAlign: m.role === "user" ? "right" : "left" }}>
                <span style={{ display: "inline-block", padding: "0.4rem 0.7rem", borderRadius: 8, background: m.role === "user" ? "#0070f3" : "var(--c-bubble-ai)", color: m.role === "user" ? "white" : "var(--c-bubble-ai-text)", maxWidth: "85%", textAlign: "left", fontSize: "0.9rem" }}>
                  {m.role === "user"
                    ? m.content
                    : <Markdown remarkPlugins={[remarkGfm]}>{m.content}</Markdown>}
                </span>
              </div>
            )
          )}
          {loading && <div style={{ color: "var(--c-text-dim)", fontSize: "0.9rem" }}>…</div>}
        </div>
      )}
      {!hasMessages && loading && <div style={{ color: "var(--c-text-dim)", fontSize: "0.9rem", marginBottom: "0.5rem" }}>…</div>}
      <div style={{ display: "flex", gap: "0.5rem" }}>
        <input
          style={{ flex: 1, padding: "0.45rem 0.6rem", fontSize: "0.9rem", border: "1px solid var(--c-input-border)", borderRadius: 5, background: "var(--c-input-bg)", color: "var(--c-text-primary)" }}
          value={input}
          onChange={e => setInput(e.target.value)}
          onKeyDown={e => {
            if (e.key === "Enter" && e.ctrlKey) { e.preventDefault(); send(true); }
            else if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(false); }
          }}
          placeholder={hasMessages ? "Reply… (Ctrl+Enter for new thread)" : "Ask AI about this view…"}
          disabled={loading}
        />
        {hasMessages && (
          <button onClick={() => setMessages([])} disabled={loading} style={{ padding: "0.45rem 0.6rem", fontSize: "0.85rem", borderRadius: 5, cursor: "pointer", background: "var(--c-bg-muted)", color: "var(--c-text-secondary)", border: "1px solid var(--c-border)" }}>
            New
          </button>
        )}
        <button onClick={() => send(false)} disabled={loading} style={{ padding: "0.45rem 0.75rem", fontSize: "0.85rem", borderRadius: 5, cursor: "pointer" }}>
          {loading ? "…" : "Ask"}
        </button>
      </div>
      <div ref={bottomRef} />
    </div>
  );
}

// ---- Inbox -----------------------------------------------------------------

function InboxPage() {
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

function Dashboard({ energy }: { energy: Energy | null }) {
  const [groups, setGroups] = useState<DashboardGroup[]>([]);
  const [loading, setLoading] = useState(true);

  async function load() {
    setLoading(true);
    try {
      const data = await fetch("/dashboard").then(r => r.json());
      setGroups(data.groups ?? []);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { load(); }, []);

  async function complete(taskId: string) {
    await fetch(`/tasks/${taskId}/complete`, { method: "POST" });
    setGroups(prev =>
      prev
        .map(g => ({ ...g, tasks: g.tasks.filter(t => t.id !== taskId) }))
        .filter(g => g.tasks.length > 0)
    );
  }

  function getContext() {
    if (groups.length === 0) return "";
    const lines = ["[Current dashboard:"];
    for (const g of groups) {
      lines.push(`Group "${g.tag}":`);
      for (const t of g.tasks) lines.push(`  - ${t.title}`);
    }
    lines.push("]");
    return lines.join("\n") + "\n";
  }

  return (
    <div>
      {loading && groups.length === 0 ? (
        <div style={{ color: "var(--c-text-dim)" }}>Loading…</div>
      ) : (
        <>
          <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: "0.75rem" }}>
            <button onClick={load} style={{ fontSize: "0.8rem", padding: "0.2rem 0.6rem" }}>
              {loading ? "Refreshing…" : "Refresh"}
            </button>
          </div>
          {groups.length === 0 ? (
            <div style={{ color: "var(--c-text-muted)", fontSize: "0.9rem" }}>
              <p>No suggested tasks yet.</p>
              <p style={{ marginTop: "0.5rem" }}>Ask the AI below to tag tasks for the dashboard — for example: "Tag some tasks for the dashboard based on what makes sense to do today."</p>
            </div>
          ) : (
            <div style={{ display: "grid", gap: "1rem" }}>
              {groups.map(g => (
                <div key={g.tag} style={{ border: "1px solid var(--c-border)", borderRadius: 8, padding: "1rem", background: "var(--c-bg-card)" }}>
                  <div style={{ fontWeight: 700, fontSize: "0.95rem", marginBottom: "0.75rem", color: "var(--c-text-primary)" }}>
                    {g.tag}
                  </div>
                  {g.tasks.map((t, i) => (
                    <div
                      key={t.id}
                      style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "0.4rem 0", borderTop: i > 0 ? "1px solid var(--c-border-light)" : undefined }}
                    >
                      <div style={{ display: "flex", alignItems: "center", flex: 1, minWidth: 0, flexWrap: "wrap" }}>
                        <span style={{ fontSize: "0.9rem", color: "var(--c-text-primary)" }}>{t.title}</span>
                        <ThreatChip level={t.threat_level} />
                        {t.energy && <Battery level={t.energy} />}
                        {t.due_days != null && <DueChip days={t.due_days} />}
                      </div>
                      <button
                        onClick={() => complete(t.id)}
                        style={{ marginLeft: "0.75rem", padding: "0.2rem 0.6rem", fontSize: "0.8rem", background: "#10b981", color: "white", border: "none", borderRadius: 4, cursor: "pointer", flexShrink: 0 }}
                      >
                        Done
                      </button>
                    </div>
                  ))}
                </div>
              ))}
            </div>
          )}
        </>
      )}

      <AiChat mode="dashboard" energy={energy} getContext={getContext} onRefresh={load} />
    </div>
  );
}

// ---- Quests ----------------------------------------------------------------

type QuestStatusFilter = "tracked" | "active" | "available";

const QUEST_STATUS_FILTERS: { id: QuestStatusFilter; label: string }[] = [
  { id: "tracked", label: "Tracked" },
  { id: "active", label: "Active" },
  { id: "available", label: "Available" },
];

function Quests({ energy }: { energy: Energy | null }) {
  const [questData, setQuestData] = useState<QuestOverviewData | null>(null);
  const [statusFilter, setStatusFilter] = useState<QuestStatusFilter>("tracked");

  async function load() {
    const params = new URLSearchParams({ status: statusFilter });
    if (energy) params.set("energy", energy);
    const data = await fetch(`/quests?${params}`).then(r => r.json());
    setQuestData(data);
  }

  useEffect(() => { load(); }, [energy, statusFilter]);

  function getContext() {
    if (!questData) return "";
    const lines = ["[Current quest overview:"];
    for (const ql of questData.quest_lines) {
      lines.push(`Quest Line: ${ql.title}`);
      for (const q of ql.quests) {
        lines.push(`  Quest: ${q.title} (${q.status})`);
        for (const t of q.tasks) lines.push(`    Task: ${t.title}${t.threat_level === "high" ? " [HIGH]" : ""}`);
      }
    }
    for (const q of questData.standalone_quests) {
      lines.push(`Quest: ${q.title} (${q.status})`);
      for (const t of q.tasks) lines.push(`  Task: ${t.title}`);
    }
    if (questData.questless_tasks.length > 0) {
      lines.push("Unassigned tasks:");
      for (const t of questData.questless_tasks) lines.push(`  - ${t.title}`);
    }
    lines.push("]");
    return lines.join("\n") + "\n";
  }

  if (!questData) return <div style={{ color: "var(--c-text-dim)" }}>Loading…</div>;

  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "0.75rem" }}>
        <div style={{ display: "flex", gap: "0.25rem" }}>
          {QUEST_STATUS_FILTERS.map(f => (
            <button
              key={f.id}
              onClick={() => setStatusFilter(f.id)}
              style={{
                padding: "0.25rem 0.6rem",
                fontSize: "0.8rem",
                background: statusFilter === f.id ? "#0070f3" : "var(--c-btn-inactive-bg)",
                color: statusFilter === f.id ? "white" : "var(--c-btn-inactive-text)",
                border: "none",
                borderRadius: 4,
                cursor: "pointer",
              }}
            >
              {f.label}
            </button>
          ))}
        </div>
        <button onClick={load} style={{ fontSize: "0.8rem", padding: "0.2rem 0.6rem" }}>Refresh</button>
      </div>
      <QuestOverview data={questData} />
      <AiChat mode="quests" energy={energy} getContext={getContext} onRefresh={load} />
    </div>
  );
}

// ---- Activity Log -----------------------------------------------------------

interface AICallData {
  id: string;
  title: string;
  created_at: string;
  request_tokens: number;
  response_tokens: number;
  total_tokens: number;
  messages: string;
}

interface LogEntryData {
  id: string;
  title: string;
  text: string;
  created_at: string;
}

type ActivityItem =
  | { kind: "ai_call"; data: AICallData }
  | { kind: "log_entry"; data: LogEntryData };

function AICalls() {
  const [items, setItems] = useState<ActivityItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [expanded, setExpanded] = useState<string | null>(null);

  async function load() {
    setLoading(true);
    try {
      const [calls, entries] = await Promise.all([
        fetch("/ai-calls").then(r => r.json()),
        fetch("/log-entries").then(r => r.json()),
      ]);
      const merged: ActivityItem[] = [
        ...calls.map((d: AICallData) => ({ kind: "ai_call" as const, data: d })),
        ...entries.map((d: LogEntryData) => ({ kind: "log_entry" as const, data: d })),
      ];
      merged.sort((a, b) => b.data.created_at.localeCompare(a.data.created_at));
      setItems(merged);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { load(); }, []);

  return (
    <div>
      <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: "0.75rem" }}>
        <button onClick={load} style={{ fontSize: "0.8rem", padding: "0.2rem 0.6rem" }}>
          {loading ? "Refreshing…" : "Refresh"}
        </button>
      </div>
      {items.length === 0 ? (
        <div style={{ color: "var(--c-text-muted)", fontSize: "0.9rem" }}>No activity yet.</div>
      ) : (
        <div style={{ display: "grid", gap: "0.5rem" }}>
          {items.map(item => {
            const id = item.data.id;
            const isExpanded = expanded === id;

            if (item.kind === "log_entry") {
              const e = item.data;
              return (
                <div key={id} style={{ border: "1px solid var(--c-border)", borderRadius: 8, padding: "0.75rem", background: "var(--c-bg-card)" }}>
                  <div style={{ display: "flex", alignItems: "baseline", gap: "0.5rem", flexWrap: "wrap" }}>
                    <span style={{ fontSize: "0.65rem", fontWeight: 700, padding: "0.1rem 0.4rem", borderRadius: 3, background: "var(--c-bg-subtle)", color: "var(--c-text-muted)", textTransform: "uppercase", letterSpacing: "0.05em" }}>log</span>
                    <span style={{ fontWeight: 600, color: "var(--c-text-primary)" }}>{e.title}</span>
                    <span style={{ fontSize: "0.8rem", color: "var(--c-text-dim)" }}>{new Date(e.created_at).toLocaleString()}</span>
                  </div>
                  {e.text && (
                    <div style={{ marginTop: "0.4rem", fontSize: "0.85rem", color: "var(--c-text-secondary)", whiteSpace: "pre-wrap" }}>{e.text}</div>
                  )}
                </div>
              );
            }

            const c = item.data;
            return (
              <div key={id} style={{ border: "1px solid var(--c-border)", borderRadius: 8, padding: "0.75rem", background: "var(--c-bg-card)" }}>
                <div
                  onClick={() => setExpanded(prev => prev === id ? null : id)}
                  style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: "0.5rem", cursor: "pointer", flexWrap: "wrap" }}
                >
                  <div style={{ display: "flex", alignItems: "baseline", gap: "0.5rem", flexWrap: "wrap" }}>
                    <span style={{ fontSize: "0.65rem", fontWeight: 700, padding: "0.1rem 0.4rem", borderRadius: 3, background: "var(--c-bg-subtle)", color: "var(--c-text-muted)", textTransform: "uppercase", letterSpacing: "0.05em" }}>ai</span>
                    <span style={{ fontWeight: 700, color: "var(--c-text-primary)" }}>{c.title}</span>
                    <span style={{ fontSize: "0.8rem", color: "var(--c-text-dim)" }}>{new Date(c.created_at).toLocaleString()}</span>
                  </div>
                  <span style={{ fontSize: "0.8rem", color: "var(--c-text-muted)", flexShrink: 0 }}>
                    {c.total_tokens} tokens ({c.request_tokens} in / {c.response_tokens} out)
                  </span>
                </div>
                {isExpanded && (
                  <pre style={{ marginTop: "0.75rem", padding: "0.5rem", fontSize: "0.75rem", overflowX: "auto", maxHeight: 400, background: "var(--c-bg-subtle)", border: "1px solid var(--c-border)", borderRadius: 4, whiteSpace: "pre-wrap", wordBreak: "break-all", textAlign: "left" }}>
                    {JSON.stringify(JSON.parse(c.messages), null, 2)}
                  </pre>
                )}</div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ---- AI Review button ------------------------------------------------------

function AiReviewButton() {
  const [status, setStatus] = useState<"idle" | "running" | "done" | "error">("idle");

  async function run() {
    if (status === "running") return;
    setStatus("running");
    try {
      await fetch("/jobs/ai-review", { method: "POST" });
      setStatus("done");
      setTimeout(() => setStatus("idle"), 3000);
    } catch {
      setStatus("error");
      setTimeout(() => setStatus("idle"), 3000);
    }
  }

  const label = { idle: "AI Review", running: "Running…", done: "Done", error: "Error" }[status];

  return (
    <button
      onClick={run}
      disabled={status === "running"}
      style={{
        padding: "0.2rem 0.6rem",
        fontSize: "0.8rem",
        borderRadius: 4,
        cursor: status === "running" ? "default" : "pointer",
        background: status === "done" ? "#10b981" : status === "error" ? "#ef4444" : "var(--c-bg-muted)",
        color: status === "done" || status === "error" ? "white" : "var(--c-text-secondary)",
        border: "1px solid var(--c-border)",
      }}
    >
      {label}
    </button>
  );
}

// ---- Progress (gamification POC) -------------------------------------------

function LevelChip({ level }: { level: number }) {
  return (
    <span style={{ fontSize: "0.7rem", padding: "0.1rem 0.4rem", borderRadius: 4, marginLeft: "0.4rem", background: "var(--c-chip-neutral-bg)", color: "var(--c-chip-neutral-text)", border: "1px solid var(--c-chip-neutral-border)", fontWeight: 600 }}>
      Lv {level}
    </span>
  );
}

function XpBar({ into, next }: { into: number; next: number }) {
  const pct = next > 0 ? Math.min((into / next) * 100, 100) : 0;
  return (
    <div style={{ background: "var(--c-border-light)", borderRadius: 3, height: 6, marginTop: "0.25rem" }}>
      <div style={{ width: `${pct}%`, background: "#0070f3", height: 6, borderRadius: 3 }} />
    </div>
  );
}

function regenLabel(r: ResourceData): string | null {
  if (r.regen_mode === "fixed")
    return `${r.regen_rate > 0 ? "+" : ""}${r.regen_rate}/day${r.default_amount != null ? ` → ${r.default_amount}` : ""}`;
  if (r.regen_mode === "proportional")
    return `${Math.round(r.regen_rate * 100)}%/day of gap → ${r.default_amount ?? 0}`;
  return null;
}

function ProgressPage({ energy }: { energy: Energy | null }) {
  const [data, setData] = useState<GamificationData | null>(null);
  const [loading, setLoading] = useState(true);
  const [newTree, setNewTree] = useState("");
  const [newSkill, setNewSkill] = useState("");
  const [newSkillTree, setNewSkillTree] = useState("");
  const [newResource, setNewResource] = useState({ title: "", amount: "0", regen_mode: "none", regen_rate: "0", default_amount: "" });

  async function load() {
    setLoading(true);
    try {
      const d = await fetch("/gamification").then(r => r.json());
      setData(d);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { load(); }, []);

  async function post(url: string, body: unknown) {
    const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    if (!res.ok) {
      const detail = await res.json().then(d => d.detail).catch(() => res.statusText);
      alert(`Request failed: ${detail}`);
    }
    await load();
  }

  async function spend(r: ResourceData) {
    const raw = window.prompt(`Spend how much ${r.title}? (have ${r.amount})`);
    if (!raw) return;
    const amount = Number(raw);
    if (!Number.isFinite(amount) || amount <= 0) return;
    await post(`/resources/${r.id}/spend`, { amount });
  }

  async function addTree() {
    if (!newTree.trim()) return;
    await post("/skill-trees", { title: newTree.trim() });
    setNewTree("");
  }

  async function addSkill() {
    if (!newSkill.trim()) return;
    await post("/skills", { title: newSkill.trim(), skill_tree_id: newSkillTree || null });
    setNewSkill("");
  }

  async function addResource() {
    if (!newResource.title.trim()) return;
    await post("/resources", {
      title: newResource.title.trim(),
      amount: Number(newResource.amount) || 0,
      regen_mode: newResource.regen_mode,
      regen_rate: Number(newResource.regen_rate) || 0,
      default_amount: newResource.default_amount === "" ? null : Number(newResource.default_amount),
    });
    setNewResource({ title: "", amount: "0", regen_mode: "none", regen_rate: "0", default_amount: "" });
  }

  function getContext() {
    if (!data) return "";
    const lines = ["[Current progress overview:"];
    for (const tree of data.skill_trees) {
      lines.push(`Skill tree "${tree.title}" — level ${tree.level}, ${tree.total_xp} XP total`);
      for (const s of tree.skills) lines.push(`  Skill "${s.title}" — level ${s.level}, ${s.xp} XP`);
    }
    for (const s of data.orphan_skills) lines.push(`Skill (no tree) "${s.title}" — level ${s.level}, ${s.xp} XP`);
    for (const r of data.resources) lines.push(`Resource "${r.title}": ${r.amount}${regenLabel(r) ? ` (${regenLabel(r)})` : ""}`);
    lines.push("]");
    return lines.join("\n") + "\n";
  }

  function skillRow(s: SkillData, indent: boolean) {
    return (
      <div key={s.id} style={{ padding: "0.35rem 0", paddingLeft: indent ? "0.75rem" : 0 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <span style={{ fontSize: "0.9rem", color: "var(--c-text-primary)" }}>
            {s.title}
            <LevelChip level={s.level} />
          </span>
          <span style={{ fontSize: "0.75rem", color: "var(--c-text-muted)" }}>
            {s.xp_into_level} / {s.xp_for_next_level} XP
          </span>
        </div>
        <XpBar into={s.xp_into_level} next={s.xp_for_next_level} />
      </div>
    );
  }

  if (!data) return <div style={{ color: "var(--c-text-dim)" }}>Loading…</div>;

  const inputStyle = { fontSize: "0.8rem", padding: "0.25rem 0.4rem", border: "1px solid var(--c-input-border)", borderRadius: 4, background: "var(--c-input-bg)", color: "var(--c-text-primary)" };
  const btnStyle = { fontSize: "0.8rem", padding: "0.25rem 0.6rem", background: "#0070f3", color: "white", border: "none", borderRadius: 4, cursor: "pointer" };

  return (
    <div>
      <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: "0.75rem" }}>
        <button onClick={load} style={{ fontSize: "0.8rem", padding: "0.2rem 0.6rem" }}>
          {loading ? "Refreshing…" : "Refresh"}
        </button>
      </div>

      <div style={{ display: "grid", gap: "1rem" }}>
        {data.skill_trees.map(tree => (
          <div key={tree.id} style={{ border: "1px solid var(--c-border)", borderRadius: 8, padding: "1rem", background: "var(--c-bg-card)" }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
              <span style={{ fontWeight: 700, fontSize: "0.95rem", color: "var(--c-text-primary)" }}>
                {tree.title}
                <LevelChip level={tree.level} />
              </span>
              <span style={{ fontSize: "0.75rem", color: "var(--c-text-muted)" }}>
                {tree.xp_into_level} / {tree.xp_for_next_level} XP
              </span>
            </div>
            <XpBar into={tree.xp_into_level} next={tree.xp_for_next_level} />
            <div style={{ marginTop: "0.5rem" }}>
              {tree.skills.length === 0
                ? <div style={{ color: "var(--c-text-dim)", fontSize: "0.8rem" }}>no skills yet</div>
                : tree.skills.map(s => skillRow(s, true))}
            </div>
          </div>
        ))}

        {data.orphan_skills.length > 0 && (
          <div style={{ border: "1px solid var(--c-border)", borderRadius: 8, padding: "1rem", background: "var(--c-bg-card)" }}>
            <div style={{ fontWeight: 700, fontSize: "0.95rem", marginBottom: "0.5rem", color: "var(--c-text-primary)" }}>Skills without a tree</div>
            {data.orphan_skills.map(s => skillRow(s, false))}
          </div>
        )}

        <div style={{ border: "1px solid var(--c-border)", borderRadius: 8, padding: "1rem", background: "var(--c-bg-card)" }}>
          <div style={{ fontWeight: 700, fontSize: "0.95rem", marginBottom: "0.5rem", color: "var(--c-text-primary)" }}>Resources</div>
          {data.resources.length === 0
            ? <div style={{ color: "var(--c-text-dim)", fontSize: "0.8rem" }}>no resources yet</div>
            : data.resources.map((r, i) => (
              <div key={r.id} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "0.4rem 0", borderTop: i > 0 ? "1px solid var(--c-border-light)" : undefined }}>
                <span style={{ fontSize: "0.9rem", color: "var(--c-text-primary)" }}>
                  {r.title}
                  <span style={{ fontWeight: 700, marginLeft: "0.4rem" }}>{Math.round(r.amount * 10) / 10}</span>
                  {regenLabel(r) && (
                    <span style={{ fontSize: "0.7rem", color: "var(--c-text-dim)", marginLeft: "0.4rem" }}>{regenLabel(r)}</span>
                  )}
                </span>
                <button onClick={() => spend(r)} style={{ ...btnStyle, background: "#10b981", flexShrink: 0 }}>Spend</button>
              </div>
            ))}
        </div>

        {/* rough create forms — placeholder until the real config UI */}
        <div style={{ border: "1px dashed var(--c-border)", borderRadius: 8, padding: "1rem" }}>
          <div style={{ fontWeight: 700, fontSize: "0.85rem", marginBottom: "0.6rem", color: "var(--c-text-muted)" }}>Add (POC)</div>
          <div style={{ display: "flex", gap: "0.4rem", marginBottom: "0.5rem", flexWrap: "wrap" }}>
            <input style={inputStyle} placeholder="New skill tree" value={newTree} onChange={e => setNewTree(e.target.value)} />
            <button style={btnStyle} onClick={addTree}>Add tree</button>
          </div>
          <div style={{ display: "flex", gap: "0.4rem", marginBottom: "0.5rem", flexWrap: "wrap" }}>
            <input style={inputStyle} placeholder="New skill" value={newSkill} onChange={e => setNewSkill(e.target.value)} />
            <select style={inputStyle} value={newSkillTree} onChange={e => setNewSkillTree(e.target.value)}>
              <option value="">no tree</option>
              {data.skill_trees.map(t => <option key={t.id} value={t.id}>{t.title}</option>)}
            </select>
            <button style={btnStyle} onClick={addSkill}>Add skill</button>
          </div>
          <div style={{ display: "flex", gap: "0.4rem", flexWrap: "wrap", alignItems: "center" }}>
            <input style={inputStyle} placeholder="New resource" value={newResource.title} onChange={e => setNewResource({ ...newResource, title: e.target.value })} />
            <input style={{ ...inputStyle, width: 60 }} placeholder="amount" value={newResource.amount} onChange={e => setNewResource({ ...newResource, amount: e.target.value })} />
            <select style={inputStyle} value={newResource.regen_mode} onChange={e => setNewResource({ ...newResource, regen_mode: e.target.value })}>
              <option value="none">no regen</option>
              <option value="fixed">fixed/day</option>
              <option value="proportional">proportional/day</option>
            </select>
            {newResource.regen_mode !== "none" && (
              <>
                <input style={{ ...inputStyle, width: 60 }} placeholder="rate" value={newResource.regen_rate} onChange={e => setNewResource({ ...newResource, regen_rate: e.target.value })} />
                <input style={{ ...inputStyle, width: 60 }} placeholder="default" value={newResource.default_amount} onChange={e => setNewResource({ ...newResource, default_amount: e.target.value })} />
              </>
            )}
            <button style={btnStyle} onClick={addResource}>Add resource</button>
          </div>
        </div>
      </div>

      <AiChat mode="progress" energy={energy} getContext={getContext} onRefresh={load} />
    </div>
  );
}

// ---- App shell -------------------------------------------------------------

export default function App() {
  const [mode, setMode] = useState<Mode>("inbox");
  const [energy, setEnergy] = useState<Energy | null>(null);

  function toggleEnergy(e: Energy) {
    setEnergy((prev) => (prev === e ? null : e));
  }

  return (
    <div style={{ maxWidth: 700, margin: "0 auto", padding: "1rem", fontFamily: "sans-serif" }}>
      {/* header */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1.5rem" }}>
        <h1 style={{ margin: 0, fontSize: "1.4rem", color: "var(--c-text-primary)" }}>Muninn</h1>
        <div style={{ display: "flex", gap: "0.75rem", alignItems: "center" }}>
          <AiReviewButton />
          <div style={{ width: 1, height: 16, background: "var(--c-border)" }} />
          <div style={{ display: "flex", gap: "0.25rem", alignItems: "center" }}>
            <span style={{ fontSize: "0.8rem", color: "var(--c-text-muted)", marginRight: "0.25rem" }}>Energy:</span>
            {ENERGY_LEVELS.map((e) => (
              <button
                key={e}
                onClick={() => toggleEnergy(e)}
                style={{
                  padding: "0.2rem 0.5rem",
                  fontSize: "0.8rem",
                  background: energy === e ? "#0070f3" : "var(--c-btn-inactive-bg)",
                  color: energy === e ? "white" : "var(--c-btn-inactive-text)",
                  border: "none",
                  borderRadius: 4,
                  cursor: "pointer",
                }}
              >
                {e}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* mode tabs */}
      <div style={{ display: "flex", gap: "0.5rem", marginBottom: "1.5rem" }}>
        {MODES.map((m) => (
          <button
            key={m.id}
            onClick={() => setMode(m.id)}
            style={{
              flex: 1,
              padding: "0.5rem",
              background: mode === m.id ? "#0070f3" : "var(--c-btn-inactive-bg)",
              color: mode === m.id ? "white" : "var(--c-btn-inactive-text)",
              border: "none",
              borderRadius: 6,
              cursor: "pointer",
              fontWeight: mode === m.id ? "bold" : "normal",
              fontSize: "0.9rem",
            }}
          >
            {m.label}
          </button>
        ))}
      </div>

      <div style={{ display: mode === "inbox" ? "block" : "none" }}>
        <InboxPage />
      </div>
      <div style={{ display: mode === "review" ? "block" : "none" }}>
        <ReviewPage energy={energy} />
      </div>
      <div style={{ display: mode === "dashboard" ? "block" : "none" }}>
        <Dashboard energy={energy} />
      </div>
      <div style={{ display: mode === "quests" ? "block" : "none" }}>
        <Quests energy={energy} />
      </div>
      <div style={{ display: mode === "progress" ? "block" : "none" }}>
        <ProgressPage energy={energy} />
      </div>
      <div style={{ display: mode === "ai_calls" ? "block" : "none" }}>
        <AICalls />
      </div>
    </div>
  );
}
