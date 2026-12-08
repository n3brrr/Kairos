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

/** The places the agents' queues hold and how many are taken. The orchestrator only plans. */
export function slots(
  profiles: readonly Schemas["AgentResponse"][],
  tasks: readonly Task[],
): { used: number; total: number } {
  const agents = profiles.filter((profile) => profile.kind === "agent");
  return {
    used: agents.reduce((sum, agent) => sum + queueUsed(agent.id, tasks), 0),
    total: agents.reduce((sum, agent) => sum + agent.queue_limit, 0),
  };
}

const open = (task: Task) => !["done", "cancelled"].includes(task.status);
const DUE_DAYS = 7;

/** The open P0 tasks, then the open P1 ones. */
export function urgentTasks(tasks: readonly Task[]): Task[] {
  return ["P0", "P1"].flatMap((priority) =>
    tasks.filter((task) => open(task) && task.priority === priority),
  );
}

/** The open tasks due within seven days of `today`, the most overdue first. */
export function dueSoon(tasks: readonly Task[], today: Date): Task[] {
  const last = new Date(today.getFullYear(), today.getMonth(), today.getDate() + DUE_DAYS);
  const two = (n: number) => String(n).padStart(2, "0");
  // A due date is a calendar day: compare it with the owner's own calendar.
  const limit = `${last.getFullYear()}-${two(last.getMonth() + 1)}-${two(last.getDate())}`;
  return tasks
    .filter((task) => open(task) && task.due_date !== null && task.due_date <= limit)
    .sort((a, b) => (a.due_date ?? "").localeCompare(b.due_date ?? ""));
}

/** What no agent can start yet: no criteria, or ready with nobody to carry it. */
export function unstarted(tasks: readonly Task[]): { noCriteria: Task[]; readyUnassigned: Task[] } {
  const live = tasks.filter(open);
  return {
    noCriteria: live.filter((task) => task.criteria.length === 0),
    readyUnassigned: live.filter((task) => task.status === "ready" && !task.assignee),
  };
}

export type BlockerGroup = { blocker: string; task: Task | undefined; waiting: Task[] };

/** The blocked tasks under what they wait for: the most waited for first, then by id. */
export function blockerGroups(tasks: readonly Task[]): BlockerGroup[] {
  const statuses = statusesOf(tasks);
  const waiting = new Map<string, Task[]>();
  for (const task of blockedTasks(tasks)) {
    for (const blocker of openBlockers(task, statuses)) {
      waiting.set(blocker, [...(waiting.get(blocker) ?? []), task]);
    }
  }
  return [...waiting]
    .map(([blocker, held]) => ({
      blocker,
      task: tasks.find((task) => task.id === blocker),
      waiting: held,
    }))
    .sort((a, b) => b.waiting.length - a.waiting.length || a.blocker.localeCompare(b.blocker));
}

export function pendingCount(
  approvals: readonly Schemas["ApprovalResponse"][],
  proposals: readonly Schemas["ProposalResponse"][],
  access: readonly Schemas["AccessRequestResponse"][],
): number {
  return approvals.length + proposals.length + access.length;
}
