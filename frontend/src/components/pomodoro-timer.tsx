import { useEffect, useRef, useState } from "react";

type Phase = "work" | "break" | "longBreak";

const PHASE_LABEL: Record<Phase, string> = {
  work: "Focus",
  break: "Break",
  longBreak: "Long Break",
};

const PHASE_COLOR: Record<Phase, string> = {
  work: "var(--c-accent)",
  break: "var(--c-info)",
  longBreak: "var(--c-success)",
};

const CYCLES_BEFORE_LONG_BREAK = 4;
const RADIUS = 80;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

function formatTime(totalSeconds: number): string {
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

function playChime() {
  try {
    const AudioCtx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.value = 880;
    gain.gain.setValueAtTime(0.15, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.6);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.6);
  } catch {
    // Web Audio unavailable — silently skip the chime.
  }
}

const durationInputCls = "w-14 text-center font-mono text-sm px-1 py-0.5 border border-[var(--c-input-border)] bg-[var(--c-input-bg)] text-[var(--c-text-primary)] hud-glow-focus disabled:opacity-40";

function DurationField({ label, minutes, onChange, disabled }: {
  label: string;
  minutes: number;
  onChange: (m: number) => void;
  disabled: boolean;
}) {
  return (
    <label className="flex flex-col items-center gap-1 font-mono text-[0.65rem] uppercase tracking-wide text-[var(--c-text-muted)]">
      {label}
      <input
        type="number"
        min={1}
        max={180}
        value={minutes}
        disabled={disabled}
        onChange={(e) => onChange(Math.max(1, Number(e.target.value) || 1))}
        className={durationInputCls}
      />
    </label>
  );
}

export function PomodoroTimer() {
  const [workMinutes, setWorkMinutes] = useState(25);
  const [breakMinutes, setBreakMinutes] = useState(5);
  const [longBreakMinutes, setLongBreakMinutes] = useState(15);
  const [phase, setPhase] = useState<Phase>("work");
  const [secondsLeft, setSecondsLeft] = useState(25 * 60);
  const [running, setRunning] = useState(false);
  const [cycles, setCycles] = useState(0);

  const durations = { work: workMinutes * 60, break: breakMinutes * 60, longBreak: longBreakMinutes * 60 };

  // Mirrors read from inside the interval callback below, so the interval itself
  // only needs to restart when `running` changes rather than on every tick-adjacent
  // state update (which would otherwise reset the 1s cadence).
  const phaseRef = useRef(phase);
  const cyclesRef = useRef(cycles);
  const durationsRef = useRef(durations);
  useEffect(() => {
    phaseRef.current = phase;
    cyclesRef.current = cycles;
    durationsRef.current = durations;
  });

  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => {
      setSecondsLeft((s) => {
        if (s > 1) return s - 1;
        playChime();
        if (phaseRef.current === "work") {
          const nextCycles = cyclesRef.current + 1;
          const nextPhase: Phase = nextCycles % CYCLES_BEFORE_LONG_BREAK === 0 ? "longBreak" : "break";
          setCycles(nextCycles);
          setPhase(nextPhase);
          return durationsRef.current[nextPhase];
        }
        setPhase("work");
        return durationsRef.current.work;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [running]);

  function advancePhase() {
    if (phase === "work") {
      const nextCycles = cycles + 1;
      const nextPhase: Phase = nextCycles % CYCLES_BEFORE_LONG_BREAK === 0 ? "longBreak" : "break";
      setCycles(nextCycles);
      setPhase(nextPhase);
      setSecondsLeft(durations[nextPhase]);
    } else {
      setPhase("work");
      setSecondsLeft(durations.work);
    }
  }

  function reset() {
    setRunning(false);
    setSecondsLeft(durations[phase]);
  }

  function updateDuration(target: Phase, minutes: number, setter: (m: number) => void) {
    setter(minutes);
    if (!running && phase === target) setSecondsLeft(minutes * 60);
  }

  const total = durations[phase];
  const fraction = total > 0 ? secondsLeft / total : 0;
  const dashoffset = CIRCUMFERENCE * (1 - fraction);
  const color = PHASE_COLOR[phase];

  return (
    <div className="hud-panel hud-frame hud-clip flex flex-col items-center gap-4 p-5">
      <div className="hud-label text-xs font-bold" style={{ color }}>{PHASE_LABEL[phase]}</div>

      <div className="relative w-[200px] h-[200px] shrink-0">
        <svg width="200" height="200" viewBox="0 0 200 200" className="-rotate-90">
          <circle cx="100" cy="100" r={RADIUS} fill="none" stroke="var(--c-border)" strokeWidth="6" />
          <circle
            cx="100" cy="100" r={RADIUS} fill="none"
            stroke={color} strokeWidth="6" strokeLinecap="square"
            strokeDasharray={CIRCUMFERENCE}
            strokeDashoffset={dashoffset}
            style={{ transition: "stroke-dashoffset 1s linear", filter: `drop-shadow(0 0 5px ${color})` }}
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <div className="font-mono text-4xl font-bold tabular-nums text-[var(--c-text-primary)]">
            {formatTime(secondsLeft)}
          </div>
          <div className="font-mono text-[0.65rem] uppercase tracking-wide text-[var(--c-text-dim)] mt-1">
            Cycle {cycles + 1}
          </div>
        </div>
      </div>

      <div className="flex gap-2">
        <button
          onClick={() => setRunning((r) => !r)}
          className="font-mono text-xs uppercase tracking-wider px-4 py-1.5 bg-[var(--c-accent)] text-[var(--c-accent-text)] font-bold hover:bg-[var(--c-accent-hover)]"
        >
          {running ? "Pause" : "Start"}
        </button>
        <button
          onClick={reset}
          className="font-mono text-xs uppercase tracking-wider px-3 py-1.5 bg-[var(--c-bg-muted)] text-[var(--c-text-secondary)] border border-[var(--c-border)] hover:bg-[var(--c-bg-panel-raised)]"
        >
          Reset
        </button>
        <button
          onClick={advancePhase}
          className="font-mono text-xs uppercase tracking-wider px-3 py-1.5 bg-[var(--c-bg-muted)] text-[var(--c-text-secondary)] border border-[var(--c-border)] hover:bg-[var(--c-bg-panel-raised)]"
        >
          Skip
        </button>
      </div>

      <div className="flex gap-4 pt-2 border-t border-[var(--c-border)] w-full justify-center">
        <DurationField label="Focus" minutes={workMinutes} disabled={running} onChange={(m) => updateDuration("work", m, setWorkMinutes)} />
        <DurationField label="Break" minutes={breakMinutes} disabled={running} onChange={(m) => updateDuration("break", m, setBreakMinutes)} />
        <DurationField label="Long Break" minutes={longBreakMinutes} disabled={running} onChange={(m) => updateDuration("longBreak", m, setLongBreakMinutes)} />
      </div>
    </div>
  );
}
