import type { Energy } from "./sidebar";
import { AiChat } from "./ai-chat";
import { useReviewNext } from "../queries/review";
import { useAdvanceReview } from "../mutations/review";

const TYPE_LABEL: Record<string, string> = {
  task: "Task",
  quest: "Quest",
  quest_line: "Quest Line",
};

export function ReviewPage({ energy }: { energy: Energy | null }) {
  const { data, error, refetch } = useReviewNext();
  const advanceReview = useAdvanceReview();

  function advance(action: "mark" | "defer" | "done") {
    if (!data?.item || advanceReview.isPending) return;
    advanceReview.mutate({ itemId: data.item.id, itemType: data.item.type, action });
  }

  if (error) return <div className="text-[var(--c-danger)] text-sm">Error loading review!</div>;
  if (!data) return <div className="text-[var(--c-text-dim)]">Loading…</div>;

  const { item, count } = data;

  function getContext() {
    if (!item) return "";
    const notes = item.gmNotes
      .map(n => `- ${n.title}${n.text ? `: ${n.text}` : ""}${n.triggerDate ? ` (due ${n.triggerDate})` : ""}`)
      .join("\n");
    return `[Reviewing ${TYPE_LABEL[item.type]}: "${item.title}". Status: ${item.status}. Text: ${item.text || "none"}. Review note: ${item.userReviewText ?? "none"}.${notes ? `\nGM notes:\n${notes}` : ""}]\n`;
  }

  return (
    <div>
      <div className="flex gap-4 mb-4 px-3.5 py-2.5 hud-panel hud-clip-sm text-sm text-[var(--c-text-muted)]">
        <span className="font-mono"><strong className={count > 0 ? "text-[var(--c-accent)]" : ""}>{count}</strong> to review</span>
        <button onClick={() => refetch()} className="ml-auto text-xs font-mono px-2 py-0.5 text-[var(--c-text-secondary)] hover:text-[var(--c-accent)]">↺ Refresh</button>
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

          {item.userReviewText && (
            <div className="text-sm text-[var(--c-review-note-color)] bg-[var(--c-review-note-bg)] px-2 py-1 mb-2 border-l-2 border-[var(--c-warn)]">
              Review note: {item.userReviewText}
            </div>
          )}
          <div className="text-xs text-[var(--c-text-dim)] mb-2 font-mono">
            Last reviewed: {item.lastUserReview.split(" ")[0]}
          </div>

          {item.gmNotes.length > 0 && (
            <div className="mb-2">
              <div className="text-xs font-mono font-semibold text-[var(--c-text-muted)] mb-1 tracking-wide">GM NOTES</div>
              {item.gmNotes.map(n => (
                <div key={n.id} className="text-sm text-[var(--c-text-secondary)] pl-2 mb-0.5">
                  • <strong>{n.title}</strong>{n.text ? `: ${n.text}` : ""} {n.triggerDate && <span className="text-[var(--c-text-dim)]">(due {n.triggerDate})</span>}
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
              disabled={advanceReview.isPending}
              className="font-mono text-xs uppercase tracking-wider px-3 py-1.5 bg-[var(--c-accent)] text-[var(--c-accent-text)] font-bold hover:bg-[var(--c-accent-hover)] disabled:opacity-50"
            >
              Mark reviewed
            </button>
            <button
              onClick={() => advance("defer")}
              disabled={advanceReview.isPending}
              className="font-mono text-xs uppercase tracking-wider px-3 py-1.5 bg-[var(--c-bg-muted)] text-[var(--c-text-secondary)] border border-[var(--c-border)] hover:bg-[var(--c-bg-panel-raised)] disabled:opacity-50"
            >
              Defer 7d
            </button>
            {item.type === "task" && (
              <button
                onClick={() => advance("done")}
                disabled={advanceReview.isPending}
                className="font-mono text-xs uppercase tracking-wider px-3 py-1.5 bg-[var(--c-success)]/15 text-[var(--c-success)] border border-[var(--c-success)]/50 hover:bg-[var(--c-success)]/25 disabled:opacity-50"
              >
                Mark done
              </button>
            )}
          </div>
        </div>
      )}

      <AiChat mode="review" energy={energy} getContext={getContext} onRefresh={() => refetch()} />
    </div>
  );
}
