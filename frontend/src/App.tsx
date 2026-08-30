import { useState } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { ReactQueryDevtools } from "@tanstack/react-query-devtools"
import { Bars3Icon } from "@heroicons/react/24/outline"
import type { Mode, Energy } from "./components/sidebar"
import Sidebar from "./components/sidebar";
import { SettingsPage } from "./components/settings-page";
import { TrackedTasks } from "./components/tracked-tasks";
import { ContextTasks } from "./components/context-tasks";
import { ResourceOverview } from "./components/resource-overview";
import { TriggerEventsBox } from "./components/trigger-events-box";
import { QuestLogPage } from "./components/quest-log-page";
import { AvailableQuestsPage } from "./components/available-quests-page";
import { SchedulePage } from "./components/schedule-page";
import { InboxPage } from "./components/inbox-page";
import { ReviewPage } from "./components/review-page";
import { FocusPage } from "./components/focus-page";
import { CharacterPage } from "./components/character-page";
import { RewardToastProvider } from "./components/reward-toast";
import { LevelUpCelebration } from "./components/level-up-overlay";

export const MODES = [
  { id: "focus", label: "Focus", component: FocusPage },
  { id: "inbox", label: "Inbox", component: InboxPage },
  { id: "review", label: "Review", component: ReviewPage },
  { id: "quest-log", label: "Quest Log", component: QuestLogPage },
  { id: "available-quests", label: "Available Quests", component: AvailableQuestsPage },
  { id: "schedule", label: "Schedule", component: SchedulePage },
  { id: "character", label: "Character", component: CharacterPage },
  { id: "settings", label: "Settings", component: SettingsPage }
] as const

interface PageProps {
  energy: Energy | null
}

const queryClient = new QueryClient()

export default function App() {
  const [mode, setMode] = useState<Mode>("focus");
  const [energy, setEnergy] = useState<Energy>("high");
  const [drawerOpen, setDrawerOpen] = useState(false);

  const pageProps: PageProps = { energy: energy }
  const activeLabel = MODES.find((m) => m.id === mode)?.label ?? "";

  return (
    <QueryClientProvider client={queryClient}>
      <RewardToastProvider>
        <div className="flex flex-col lg:flex-row min-h-screen">
          <Sidebar
            mode={mode}
            onModeChange={setMode}
            energy={energy}
            onToggleEnergy={setEnergy}
            open={drawerOpen}
            onClose={() => setDrawerOpen(false)}
          />

          <div className="flex-1 min-w-0 flex flex-col">
            {/* mobile top bar */}
            <div className="lg:hidden flex items-center gap-3 px-4 py-3 border-b border-[var(--c-border)] bg-[var(--c-bg-panel)]">
              <button
                onClick={() => setDrawerOpen(true)}
                className="p-1 text-[var(--c-accent)]"
                aria-label="Open menu"
              >
                <Bars3Icon className="w-6 h-6" />
              </button>
              <span className="font-mono text-sm font-bold tracking-wider text-[var(--c-text-primary)]">{activeLabel}</span>
            </div>

            <div className="flex-1 max-w-2xl w-full mx-auto p-4">
              {/* header */}
              <div className="hidden lg:flex justify-between items-center mb-6">
                <h1 className="font-mono text-xl font-bold tracking-[0.1em] text-[var(--c-text-primary)]">{activeLabel}</h1>
              </div>

              {MODES.map((m) => {
                const Component = m.component
                return (
                  <div key={m.id} className={m.id === mode ? "" : "hidden"}><Component {...pageProps} /></div>
                )
              })}
            </div>
          </div>

          {mode !== "focus" && (
            <div className="flex flex-col gap-4 p-4 lg:w-80 xl:w-140 lg:shrink-0">
              <TrackedTasks />
              <ContextTasks />
              <TriggerEventsBox />
              <ResourceOverview />
            </div>
          )}
        </div>
        <LevelUpCelebration />
        {import.meta.env.DEV && <ReactQueryDevtools />}
      </RewardToastProvider>
    </QueryClientProvider>
  );
}
