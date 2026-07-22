import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import type { Reward } from "../queries/actionables";
import { useRewardLines } from "./reward-badges";

type ToastEntry = { id: number; title: string; rewards: Reward[] };

type RewardToastContextValue = {
  notify: (title: string, rewards?: Reward[]) => void;
};

const RewardToastContext = createContext<RewardToastContextValue | null>(null);

const VISIBLE_MS = 3500;
const EXIT_MS = 200;

function RewardToast({ entry, onDone }: { entry: ToastEntry; onDone: (id: number) => void }) {
  const [leaving, setLeaving] = useState(false);
  const { skillLines, positiveLines, negativeLines } = useRewardLines(entry.rewards);

  useEffect(() => {
    const leaveTimer = setTimeout(() => setLeaving(true), VISIBLE_MS);
    const removeTimer = setTimeout(() => onDone(entry.id), VISIBLE_MS + EXIT_MS);
    return () => {
      clearTimeout(leaveTimer);
      clearTimeout(removeTimer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div
      className={`${leaving ? "reward-toast-exit" : "reward-toast-enter"} hud-panel hud-clip-sm px-3 py-2 shadow-[0_0_20px_rgba(0,0,0,0.5)] text-sm min-w-48 max-w-72 border-[var(--c-accent)]/40`}
    >
      <div className="font-mono text-xs font-bold text-[var(--c-text-primary)] truncate">
        <span className="text-[var(--c-success)]">&#9679;</span> {entry.title}
      </div>
      {skillLines.map((line) => (
        <div key={line} className="text-[var(--c-accent)] text-xs mt-0.5">{line}</div>
      ))}
      {positiveLines.map((line) => (
        <div key={line} className="text-[var(--c-success)] text-xs mt-0.5">{line}</div>
      ))}
      {negativeLines.map((line) => (
        <div key={line} className="text-[var(--c-danger)] text-xs mt-0.5">{line}</div>
      ))}
    </div>
  );
}

export function RewardToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastEntry[]>([]);
  const nextId = useRef(0);

  const notify = useCallback((title: string, rewards?: Reward[]) => {
    if (!rewards || rewards.length === 0) return;
    const id = nextId.current++;
    setToasts((prev) => [...prev, { id, title, rewards }]);
  }, []);

  const remove = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  return (
    <RewardToastContext.Provider value={{ notify }}>
      {children}
      <div className="fixed bottom-4 right-4 z-50 flex flex-col-reverse gap-2">
        {toasts.map((t) => (
          <RewardToast key={t.id} entry={t} onDone={remove} />
        ))}
      </div>
    </RewardToastContext.Provider>
  );
}

export function useRewardToast(): RewardToastContextValue {
  const ctx = useContext(RewardToastContext);
  if (!ctx) throw new Error("useRewardToast must be used within a RewardToastProvider");
  return ctx;
}
