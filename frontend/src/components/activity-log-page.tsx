import { useState } from "react";
import { useActivityLog } from "../queries/activity-log"

export function ActivityLogPage() {
  const { data, isLoading, isFetching, refetch } = useActivityLog();
  const [expanded, setExpanded] = useState<string | null>(null);

  const items = data ?? [];

  return (
    <div>
      <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: "0.75rem" }}>
        <button onClick={() => refetch()} style={{ fontFamily: "var(--font-mono)", fontSize: "0.7rem", textTransform: "uppercase", letterSpacing: "0.05em", padding: "0.3rem 0.7rem", background: "var(--c-bg-muted)", color: "var(--c-text-secondary)", border: "1px solid var(--c-border)", cursor: "pointer" }}>
          {isFetching ? "Refreshing…" : "Refresh"}
        </button>
      </div>
      {isLoading ? (
        <div style={{ color: "var(--c-text-dim)" }}>Loading…</div>
      ) : items.length === 0 ? (
        <div style={{ color: "var(--c-text-muted)", fontSize: "0.9rem" }}>No activity yet.</div>
      ) : (
        <div style={{ display: "grid", gap: "0.5rem" }}>
          {items.map(item => {
            const id = item.data.id;
            const isExpanded = expanded === id;

            if (item.kind === "log_entry") {
              const e = item.data;
              return (
                <div key={id} className="hud-panel hud-clip-sm" style={{ padding: "0.75rem" }}>
                  <div style={{ display: "flex", alignItems: "baseline", gap: "0.5rem", flexWrap: "wrap" }}>
                    <span style={{ fontFamily: "var(--font-mono)", fontSize: "0.65rem", fontWeight: 700, padding: "0.1rem 0.4rem", background: "var(--c-bg-subtle)", color: "var(--c-text-muted)", textTransform: "uppercase", letterSpacing: "0.05em" }}>log</span>
                    <span style={{ fontWeight: 600, color: "var(--c-text-primary)" }}>{e.title}</span>
                    <span style={{ fontSize: "0.8rem", color: "var(--c-text-dim)" }}>{new Date(e.createdAt).toLocaleString()}</span>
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
                    <span style={{ fontFamily: "var(--font-mono)", fontSize: "0.65rem", fontWeight: 700, padding: "0.1rem 0.4rem", background: "var(--c-accent-glow-soft)", color: "var(--c-accent)", textTransform: "uppercase", letterSpacing: "0.05em" }}>ai</span>
                    <span style={{ fontWeight: 700, color: "var(--c-text-primary)" }}>{c.title}</span>
                    <span style={{ fontSize: "0.8rem", color: "var(--c-text-dim)" }}>{new Date(c.createdAt).toLocaleString()}</span>
                  </div>
                  <span style={{ fontSize: "0.8rem", color: "var(--c-text-muted)", flexShrink: 0 }}>
                    {c.totalTokens} tokens ({c.requestTokens} in / {c.responseTokens} out)
                  </span>
                </div>
                {c.toolEvents.length > 0 && (
                  <ul style={{ marginTop: "0.5rem", paddingLeft: "1.1rem", fontSize: "0.85rem", color: "var(--c-text-secondary)" }}>
                    {c.toolEvents.map((event, i) => <li key={i}>{event}</li>)}
                  </ul>
                )}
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
