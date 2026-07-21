import { useState } from "react";
import type { Energy } from "./sidebar"
import { ProgressPage } from "./progress-page"
import { ActivityLogPage } from "./activity-log-page"

type SettingsTab = "progress" | "activity";

const SETTINGS_TABS: { id: SettingsTab; label: string }[] = [
  { id: "progress", label: "Progress" },
  { id: "activity", label: "Activity Log" },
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
              fontSize: "0.8rem",
              background: tab === t.id ? "#0070f3" : "var(--c-btn-inactive-bg)",
              color: tab === t.id ? "white" : "var(--c-btn-inactive-text)",
              border: "none",
              borderRadius: 4,
              cursor: "pointer",
            }}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === "progress" ? <ProgressPage energy={energy} /> : <ActivityLogPage />}
    </div>
  );
}
