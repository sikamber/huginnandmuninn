import { useState, useEffect } from "react";
import type { Energy } from "./sidebar";
import { AiChat } from "./ai-chat";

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

const TYPE_LABEL: Record<string, string> = {
  task: "Task",
  quest: "Quest",
  quest_line: "Quest Line",
};

export function ReviewPage({ energy }: { energy: Energy | null }) {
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

  if (!state) return <div className="text-[var(--c-text-dim)]">Loading…</div>;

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
      <div className="flex gap-4 mb-4 px-3.5 py-2.5 hud-panel hud-clip-sm text-sm text-[var(--c-text-muted)]">
        <span className="font-mono"><strong className={count > 0 ? "text-[var(--c-accent)]" : ""}>{count}</strong> to review</span>
        <button onClick={load} className="ml-auto text-xs font-mono px-2 py-0.5 text-[var(--c-text-secondary)] hover:text-[var(--c-accent)]">↺ Refresh</button>
      </div>

      {!item ? (
        <div className="text-[var(--c-text-muted)] text-sm py-6">All caught up — nothing needs review.</div>
      ) : (
        <div className="hud-panel hud-clip p-4 mb-1">
          <div className="flex gap-2 items-center mb-3 flex-wrap">
            <span className="font-mono text-[0.65rem] font-bold px-2 py-0.5 bg-[var(--c-badge-bg)] text-[var(--c-badge-color)] uppercase tracking-wider">
              {TYPE_LABEL[item.type]}
            </span>
          </div>

          <div className="font-mono font-bold text-base mb-2 text-[var(--c-text-primary)]">{item.title}</div>
          {item.text && (
            <div className="text-sm text-[var(--c-text-secondary)] mb-2">{item.text}</div>
          )}

          {item.user_review_text && (
            <div className="text-sm text-[var(--c-review-note-color)] bg-[var(--c-review-note-bg)] px-2 py-1 mb-2 border-l-2 border-[var(--c-warn)]">
              Review note: {item.user_review_text}
            </div>
          )}
          <div className="text-xs text-[var(--c-text-dim)] mb-2 font-mono">
            Last reviewed: {item.last_user_review.split(" ")[0]}
          </div>

          {item.gm_notes.length > 0 && (
            <div className="mb-2">
              <div className="text-xs font-mono font-semibold text-[var(--c-text-muted)] mb-1 tracking-wide">GM NOTES</div>
              {item.gm_notes.map(n => (
                <div key={n.id} className="text-sm text-[var(--c-text-secondary)] pl-2 mb-0.5">
                  • <strong>{n.title}</strong>{n.text ? `: ${n.text}` : ""} {n.trigger_date && <span className="text-[var(--c-text-dim)]">(due {n.trigger_date})</span>}
                </div>
              ))}
            </div>
          )}

          {item.tasks && item.tasks.length > 0 && (
            <div className="mb-2">
              <div className="text-xs font-mono font-semibold text-[var(--c-text-muted)] mb-1 tracking-wide">TASKS</div>
              {item.tasks.map(t => (
                <div key={t.id} className="text-sm text-[var(--c-text-secondary)] pl-2 mb-0.5">
                  • {t.title} <span className="text-[var(--c-text-dim)]">({t.status})</span>
                </div>
              ))}
            </div>
          )}

          {item.quests && item.quests.length > 0 && (
            <div className="mb-2">
              <div className="text-xs font-mono font-semibold text-[var(--c-text-muted)] mb-1 tracking-wide">QUESTS</div>
              {item.quests.map(q => (
                <div key={q.id} className="text-sm text-[var(--c-text-secondary)] pl-2 mb-0.5">
                  • {q.title} <span className="text-[var(--c-text-dim)]">({q.status})</span>
                </div>
              ))}
            </div>
          )}

          <div className="flex gap-2 mt-3 flex-wrap">
            <button
              onClick={() => advance("mark")}
              disabled={acting}
              className="font-mono text-xs uppercase tracking-wider px-3 py-1.5 bg-[var(--c-accent)] text-[var(--c-accent-text)] font-bold hover:bg-[var(--c-accent-hover)] disabled:opacity-50"
            >
              Mark reviewed
            </button>
            <button
              onClick={() => advance("defer")}
              disabled={acting}
              className="font-mono text-xs uppercase tracking-wider px-3 py-1.5 bg-[var(--c-bg-muted)] text-[var(--c-text-secondary)] border border-[var(--c-border)] hover:bg-[var(--c-bg-panel-raised)] disabled:opacity-50"
            >
              Defer 7d
            </button>
            {item.type === "task" && (
              <button
                onClick={() => advance("done")}
                disabled={acting}
                className="font-mono text-xs uppercase tracking-wider px-3 py-1.5 bg-[var(--c-success)]/15 text-[var(--c-success)] border border-[var(--c-success)]/50 hover:bg-[var(--c-success)]/25 disabled:opacity-50"
              >
                Mark done
              </button>
            )}
          </div>
        </div>
      )}

      <AiChat key={item?.id ?? "empty"} mode="review" energy={energy} getContext={getContext} onRefresh={load} />
    </div>
  );
}
