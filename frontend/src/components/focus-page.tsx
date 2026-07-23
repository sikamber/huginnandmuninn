import { TrackedTasks } from "./tracked-tasks";
import { PomodoroTimer } from "./pomodoro-timer";

export function FocusPage() {
  return (
    <div className="flex flex-col gap-4">
      <TrackedTasks />
      <PomodoroTimer />
    </div>
  );
}
