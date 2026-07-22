import { useState, useEffect } from "react";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { AiChat } from "./ai-chat";

interface InboxItem {
  id: string;
  text: string;
  status: string;
}

interface InboxState {
  item: InboxItem | null;
  count: number;
}

export function InboxPage() {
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
        className="w-full h-28 sm:h-32 text-sm p-3 box-border bg-[var(--c-input-bg)] text-[var(--c-text-primary)] border border-[var(--c-input-border)] hud-glow-focus"
        value={content}
        onChange={(e) => setContent(e.target.value)}
        onKeyDown={(e) => e.key === "Enter" && e.ctrlKey && drop()}
        placeholder="What's on your mind? No AI, just capture."
        autoFocus
      />
      <div className="flex justify-between items-center mt-2 mb-6">
        <span className="text-[var(--c-text-dim)] text-xs font-mono">Ctrl+Enter to drop</span>
        <button
          onClick={drop}
          disabled={dropStatus === "saving"}
          className="font-mono text-xs uppercase tracking-wider px-3 py-1.5 bg-[var(--c-accent)]/10 border border-[var(--c-accent)]/50 text-[var(--c-accent)] hover:bg-[var(--c-accent)]/20 disabled:opacity-50"
        >
          {dropStatus === "saved" ? "Dropped" : dropStatus === "saving" ? "..." : "Drop"}
        </button>
      </div>

      <div className="flex items-center gap-4 mb-4 px-3.5 py-2.5 hud-panel hud-clip-sm text-sm text-[var(--c-text-muted)]">
        <span className="font-mono"><strong className={count > 0 ? "text-[var(--c-accent)]" : ""}>{count}</strong> to process</span>
        <button onClick={load} className="ml-auto text-xs font-mono px-2 py-0.5 text-[var(--c-text-secondary)] hover:text-[var(--c-accent)]">↺ Refresh</button>
      </div>

      {!state ? (
        <div className="text-[var(--c-text-dim)]">Loading…</div>
      ) : !item ? (
        <div className="text-[var(--c-text-muted)] text-sm py-6">Inbox clear.</div>
      ) : (
        <div className="hud-panel hud-clip p-4 mb-1">
          <div className="text-sm text-[var(--c-text-primary)] mb-3">
            <Markdown remarkPlugins={[remarkGfm]}>{item.text}</Markdown>
          </div>
          <div className="flex gap-2 flex-wrap">
            <button
              onClick={() => advance("processed")}
              disabled={acting}
              className="font-mono text-xs uppercase tracking-wider px-3 py-1.5 bg-[var(--c-accent)] text-[var(--c-accent-text)] font-bold hover:bg-[var(--c-accent-hover)] disabled:opacity-50"
            >
              Mark processed
            </button>
            <button
              onClick={() => advance("deferred")}
              disabled={acting}
              className="font-mono text-xs uppercase tracking-wider px-3 py-1.5 bg-[var(--c-bg-muted)] text-[var(--c-text-secondary)] border border-[var(--c-border)] hover:bg-[var(--c-bg-panel-raised)] disabled:opacity-50"
            >
              Defer
            </button>
          </div>
        </div>
      )}

      <AiChat key={item?.id ?? "empty"} mode="inbox" energy={null} getContext={getContext} />
    </div>
  );
}
