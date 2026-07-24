import { useState, useRef, useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import type { Energy } from "./sidebar"
import { actionablesKey } from "../queries/actionables"
import { gamificationsKey } from "../queries/gamifications"

interface AiMessage {
  role: "user" | "assistant" | "tool" | "error";
  content: string;
  historyContent?: string;
}

async function readErrorDetail(res: Response): Promise<string> {
  return res.json().then(d => d.detail).catch(() => null) ?? `Request failed (${res.status})`;
}

// Mirrors chat_deps.HttpChatMode on the backend — keep in sync.
export type AiChatMode = "inbox" | "review" | "quest-log" | "available-quests" | "progress" | "schedule";

interface AiChatProps {
  mode: AiChatMode;
  energy: Energy | null;
  getContext?: () => string;
  onRefresh?: () => void;
}

export function AiChat({ mode, energy, getContext, onRefresh }: AiChatProps) {
  const [messages, setMessages] = useState<AiMessage[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  const queryClient = useQueryClient();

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
        if (m.role === "tool" || m.role === "error") return acc;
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
      const res = await fetch("/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: apiMessage, history, energy_level: energy, mode }),
      });

      if (!res.ok) {
        const detail = await readErrorDetail(res);
        setMessages(prev => [...prev, { role: "error", content: detail }]);
        return;
      }

      const { response, tool_events } = await res.json();

      setMessages(prev => [
        ...prev,
        ...(tool_events ?? []).map((e: string) => ({ role: "tool" as const, content: e })),
        { role: "assistant", content: response },
      ]);
      if (tool_events?.length > 0) {
        queryClient.invalidateQueries({ queryKey: actionablesKey });
        queryClient.invalidateQueries({ queryKey: gamificationsKey });
        onRefresh?.();
      }
    } catch (err) {
      setMessages(prev => [...prev, { role: "error", content: err instanceof Error ? err.message : "Request failed" }]);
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
                <span style={{ display: "inline-block", padding: "0.2rem 0.6rem", background: "var(--c-tool-bg)", color: "var(--c-tool-color)", fontSize: "0.78rem", fontFamily: "var(--font-mono)", borderLeft: "3px solid var(--c-tool-border)" }}>
                  {m.content}
                </span>
              </div>
            ) : m.role === "error" ? (
              <div key={i} style={{ marginBottom: "0.6rem" }}>
                <span style={{ display: "inline-block", padding: "0.4rem 0.7rem", background: "color-mix(in srgb, var(--c-danger) 15%, transparent)", color: "var(--c-danger)", border: "1px solid color-mix(in srgb, var(--c-danger) 50%, transparent)", maxWidth: "85%", fontSize: "0.9rem" }}>
                  {m.content}
                </span>
              </div>
            ) : (
              <div key={i} style={{ marginBottom: "0.6rem", textAlign: m.role === "user" ? "right" : "left" }}>
                <span
                  className={m.role === "user" ? "hud-clip-sm" : ""}
                  style={{ display: "inline-block", padding: "0.4rem 0.7rem", background: m.role === "user" ? "var(--c-accent)" : "var(--c-bubble-ai)", color: m.role === "user" ? "var(--c-accent-text)" : "var(--c-bubble-ai-text)", maxWidth: "85%", textAlign: "left", fontSize: "0.9rem", border: m.role === "user" ? "none" : "1px solid var(--c-border)" }}
                >
                  {m.role === "user"
                    ? m.content
                    : <Markdown remarkPlugins={[remarkGfm]}>{m.content}</Markdown>}
                </span>
              </div>
            )
          )}
          {loading && <div className="hud-pulse" style={{ color: "var(--c-accent)", fontSize: "0.9rem", fontFamily: "var(--font-mono)" }}>…</div>}
        </div>
      )}
      {!hasMessages && loading && <div className="hud-pulse" style={{ color: "var(--c-accent)", fontSize: "0.9rem", fontFamily: "var(--font-mono)", marginBottom: "0.5rem" }}>…</div>}
      <div style={{ display: "flex", gap: "0.5rem" }}>
        <input
          className="hud-glow-focus"
          style={{ flex: 1, minWidth: 0, padding: "0.45rem 0.6rem", fontSize: "0.9rem", border: "1px solid var(--c-input-border)", background: "var(--c-input-bg)", color: "var(--c-text-primary)" }}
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
          <button onClick={() => setMessages([])} disabled={loading} style={{ padding: "0.45rem 0.6rem", fontFamily: "var(--font-mono)", fontSize: "0.8rem", textTransform: "uppercase", letterSpacing: "0.05em", cursor: "pointer", background: "var(--c-bg-muted)", color: "var(--c-text-secondary)", border: "1px solid var(--c-border)" }}>
            New
          </button>
        )}
        <button onClick={() => send(false)} disabled={loading} style={{ padding: "0.45rem 0.75rem", fontFamily: "var(--font-mono)", fontSize: "0.8rem", textTransform: "uppercase", letterSpacing: "0.05em", fontWeight: 700, cursor: "pointer", background: "var(--c-accent)", color: "var(--c-accent-text)", border: "none" }}>
          {loading ? "…" : "Ask"}
        </button>
      </div>
      <div ref={bottomRef} />
    </div>
  );
}
