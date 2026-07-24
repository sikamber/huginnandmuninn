import { TrackedTasks } from "./tracked-tasks";
import { NowTasks } from "./now-tasks";
import { PomodoroTimer } from "./pomodoro-timer";

export function FocusPage() {
  return (
    <div className="flex flex-col gap-4">
      <TrackedTasks />
      <NowTasks />
      <PomodoroTimer />
    </div>
  );
}
