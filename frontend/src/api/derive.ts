/**
 * What the screens read off the board's lists. Display only: no function here decides what is
 * allowed (golden rule 1).
 */
import { openBlockers, statusesOf } from "./blockers";
import type { components } from "./schema";

type Schemas = components["schemas"];
type Task = Schemas["TaskResponse"];

/** The tasks that take a place in an agent's queue. */
export function queueUsed(agentId: string, tasks: readonly Task[]): number {
  return tasks.filter(
    (task) => task.assignee === agentId && ["ready", "in_progress"].includes(task.status),
  ).length;
}

export type Activity = { state: "working" | "waiting" | "idle"; taskId: string | null };

/** Derived from the tasks, not from whether a session is connected (design §5.2). */
export function agentActivity(agentId: string, tasks: readonly Task[]): Activity {
  const first = (status: Schemas["Status"]) =>
    tasks.find((task) => task.assignee === agentId && task.status === status);
  const running = first("in_progress");
  if (running) return { state: "working", taskId: running.id };
  const delivered = first("in_review");
  if (delivered) return { state: "waiting", taskId: delivered.id };
  return { state: "idle", taskId: null };
}

export function criteriaMet(task: Task): { met: number; total: number } {
  return {
    met: task.criteria.filter((criterion) => criterion.evidence.length > 0).length,
    total: task.criteria.length,
  };
}

export function blockedTasks(tasks: readonly Task[]): Task[] {
  const statuses = statusesOf(tasks);
  return tasks.filter(
    (task) =>
      !["done", "cancelled"].includes(task.status) && openBlockers(task, statuses).length > 0,
  );
}

export function pendingCount(
  approvals: readonly Schemas["ApprovalResponse"][],
  proposals: readonly Schemas["ProposalResponse"][],
): number {
  return approvals.length + proposals.length;
}
