import type { components } from "./schema";

type Task = components["schemas"]["TaskResponse"];
type Status = components["schemas"]["Status"];

const CLOSED: ReadonlySet<Status> = new Set<Status>(["done", "cancelled"]);

/** Each task's status by id, to look blockers up. */
export function statusesOf(tasks: readonly Task[]): ReadonlyMap<string, Status> {
  return new Map(tasks.map((task) => [task.id, task.status]));
}

/**
 * The blockers of a task that still block it, counted as the domain counts them
 * (`domain/graph.py`, `open_blockers`): `blocked_by` keeps every dependency link, a done or
 * cancelled blocker no longer blocks, and a blocker the list does not know still does. This only
 * shows what the server's data says; it never decides a move.
 */
export function openBlockers(task: Task, statuses: ReadonlyMap<string, Status>): string[] {
  return task.blocked_by.filter((id) => {
    const status = statuses.get(id);
    return status === undefined || !CLOSED.has(status);
  });
}
