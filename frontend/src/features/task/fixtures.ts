import type { components } from "../../api/schema";
import { type APPROVALS, boardRoutes, task } from "../../test/board";
import { mockFetch, type Reply } from "../../test/mockFetch";
import { renderApp, SESSION } from "../../test/renderApp";

type Event = components["schemas"]["EventResponse"];

export const FULL = task({
  id: "t08",
  title: "Rate-limit the token endpoint",
  status: "in_review",
  priority: "P1",
  assignee: "a1",
  parent_id: "ui",
  type: "feature",
  labels: ["ui", "slice-5"],
  start_date: "2026-12-02",
  due_date: "2026-12-05",
  description: "Slow down guessing of tokens.",
  delivery_summary: "All criteria have evidence.",
  blocked_by: ["t06"],
  criteria: [
    {
      id: "c1",
      text: "Opens from a direct link",
      evidence: [{ kind: "command_output", content: "pnpm e2e passed", added_by: "a1" }],
    },
    { id: "c2", text: "Shows the evidence", evidence: [] },
  ],
  subtasks: [
    { id: "s1", title: "Fields", status: "done" },
    { id: "s2", title: "Comments", status: "in_review" },
  ],
});
export const BLOCKER = task({ id: "t06", title: "Fix the login loop", status: "in_progress" });
export const BLOCKED = task({ id: "t11", title: "Document the cookie", blocked_by: ["t08"] });
export const OTHER_PROJECT = task({ id: "t04", title: "Elsewhere", project_id: "lab" });

export const event = (seq: number, fields: Partial<Event> = {}): Event => ({
  seq,
  id: `e${seq}`,
  at: new Date().toISOString(),
  actor_kind: "agent",
  actor_id: "a1",
  via: null,
  entity_id: "t08",
  type: "status_changed",
  payload: { from: "in_progress", to: "in_review" },
  reason: null,
  hash: `${String(seq).padStart(4, "0")}${"ab".repeat(30)}`,
  ...fields,
});

export const OK = { ok: true, checked: 12, broken_at: null };

export type Open = {
  tasks?: ReturnType<typeof task>[];
  approvals?: typeof APPROVALS;
  comments?: { author: string; text: string; at: string }[];
  events?: Event[];
  check?: unknown;
  routes?: Record<string, Reply | Promise<Reply> | ((request: Request) => Reply | Promise<Reply>)>;
  path?: string;
};

/** The task page at its address, with everything it reads answered. */
export function open({
  tasks = [FULL, BLOCKER, BLOCKED, OTHER_PROJECT],
  approvals = [],
  comments = [],
  events = [event(2), event(1, { type: "item_created", payload: {} })],
  check = OK,
  routes = {},
  path = "/kanban/kairos/tasks/t08",
}: Open = {}) {
  const fetched = mockFetch({
    "GET /api/session": { json: SESSION },
    ...boardRoutes({ tasks, approvals }),
    "GET /api/tasks/t08/comments": { json: comments },
    "GET /api/tasks/t08/history": { json: events },
    "GET /api/history/verify": { json: check },
    ...routes,
  });
  return { ...renderApp(path), fetched };
}
