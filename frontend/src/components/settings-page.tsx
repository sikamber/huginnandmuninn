import { useState } from "react";
import type { Energy } from "./sidebar"
import { ProgressPage } from "./progress-page"
import { ActivityLogPage } from "./activity-log-page"
import { TriggerEventsPage } from "./trigger-events-page"
import { RecurringPage } from "./recurring-page"

type SettingsTab = "progress" | "activity" | "trigger-events" | "recurring";

const SETTINGS_TABS: { id: SettingsTab; label: string }[] = [
  { id: "progress", label: "Progress" },
  { id: "activity", label: "Activity Log" },
  { id: "trigger-events", label: "Trigger Events" },
  { id: "recurring", label: "Recurring" },
];

export function SettingsPage({ energy }: { energy: Energy | null }) {
  const [tab, setTab] = useState<SettingsTab>("progress");

  return (
    <div>
      <div style={{ display: "flex", gap: "0.25rem", marginBottom: "1rem" }}>
        {SETTINGS_TABS.map(t => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            style={{
              padding: "0.25rem 0.6rem",
              fontFamily: "var(--font-mono)",
              fontSize: "0.75rem",
              textTransform: "uppercase",
              letterSpacing: "0.05em",
              fontWeight: tab === t.id ? 700 : 400,
              background: tab === t.id ? "var(--c-accent-glow-soft)" : "var(--c-btn-inactive-bg)",
              color: tab === t.id ? "var(--c-accent)" : "var(--c-btn-inactive-text)",
              border: tab === t.id ? "1px solid var(--c-accent)" : "1px solid transparent",
              cursor: "pointer",
            }}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === "progress" && <ProgressPage energy={energy} />}
      {tab === "activity" && <ActivityLogPage />}
      {tab === "trigger-events" && <TriggerEventsPage />}
      {tab === "recurring" && <RecurringPage />}
    </div>
  );
}
