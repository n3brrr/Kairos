/**
 * Mock board data for UI tests, shaped like the demo seed (`tools/demo/seed.py`) and typed by the
 * generated contract, plus the `mockFetch` routes that serve it.
 */
import type { components } from "../api/schema";
import type { Reply } from "./mockFetch";

type Schemas = components["schemas"];
export type Task = Schemas["TaskResponse"];
export type Project = Schemas["ProjectResponse"];
export type Agent = Schemas["AgentResponse"];
export type Approval = Schemas["ApprovalResponse"];
export type Proposal = Schemas["ProposalResponse"];
export type Epic = Schemas["EpicResponse"];
export type Token = Schemas["TokenResponse"];
export type Access = Schemas["AccessRequestResponse"];

export const LONG_TITLE =
  `Investigate why the nightly export ${"keeps timing out ".repeat(40)}`.trim();

export function task(fields: Partial<Task> & Pick<Task, "id" | "title">): Task {
  return {
    type: "feature",
    project_id: "kairos",
    created_by: "owner",
    parent_id: null,
    status: "backlog",
    priority: "P2",
    description: "",
    labels: [],
    start_date: null,
    due_date: null,
    recurrence: null,
    criteria: [],
    subtasks: [],
    blocked_by: [],
    assignee: null,
    delivery_summary: "",
    working_notes: "",
    ...fields,
  };
}

export const PROJECTS: Project[] = [
  { id: "kairos", title: "Kairos", area: "Development", status: "active" },
  { id: "lab", title: "Lab", area: "Research", status: "paused" },
];

export const EPICS: Epic[] = [{ id: "ui", project_id: "kairos", title: "Owner UI" }];

export const TASKS: Task[] = [
  task({ id: "t01", title: "Add a dark-mode toggle", status: "proposed", created_by: "a1" }),
  task({ id: "t02", title: "Export the board as CSV", priority: "P1" }),
  task({
    id: "t06",
    title: "Fix the login redirect loop",
    status: "in_progress",
    priority: "P0",
    assignee: "a1",
  }),
  task({ id: "t08", title: "Rate-limit the token endpoint", status: "in_review", assignee: "a1" }),
  task({ id: "t09", title: "Set up the Docker volume", status: "done" }),
  task({ id: "t10", title: "Try a different icon set", status: "cancelled" }),
  task({ id: "t11", title: "Document the session cookie", blocked_by: ["t06"] }),
  task({ id: "t04", title: LONG_TITLE, project_id: "lab", type: "research" }),
  task({ id: "t14", title: "Collect the vocabulary list", project_id: "lab", status: "ready" }),
];

export const AGENTS: Agent[] = [
  {
    id: "o1",
    kind: "orchestrator",
    allowed_task_types: ["bug", "feature"],
    allowed_project_ids: ["kairos", "lab"],
    queue_limit: 5,
  },
  {
    id: "a1",
    kind: "agent",
    allowed_task_types: ["bug", "chore"],
    allowed_project_ids: ["kairos"],
    queue_limit: 3,
  },
];

export const APPROVALS: Approval[] = [
  {
    task_id: "t08",
    kind: "delivery",
    requested_by: "a1",
    reason: "All criteria have evidence.",
    state: "pending",
    note: null,
  },
  {
    task_id: "t06",
    kind: "cancellation",
    requested_by: "a1",
    reason: "Already fixed upstream.",
    state: "pending",
    note: null,
  },
];

export const PROPOSALS: Proposal[] = [
  {
    id: 1,
    project_id: "sandbox",
    kind: "open_project",
    requested_by: "o1",
    via: null,
    summary: "A scratch project to try ideas.",
    files: ["docs/superpowers/specs/sandbox.md"],
    title: "Sandbox",
    area: "Research",
    target_status: null,
    state: "pending",
    note: null,
  },
];

export const ACCESS: Access[] = [
  {
    id: "acc_1",
    kind: "enrol",
    agent_id: "builder",
    agent_kind: "agent",
    task_types: ["bug", "chore"],
    project_ids: ["kairos"],
    requested_at: "2026-12-07T10:00:00Z",
    state: "pending",
    note: null,
    code: "A1B2C3",
  },
];

/** The `mockFetch` routes of a board; pass empty lists for an empty board. */
export function boardRoutes(
  board: {
    projects?: Project[];
    tasks?: Task[];
    agents?: Agent[];
    approvals?: Approval[];
    proposals?: Proposal[];
    epics?: Epic[];
    tokens?: Token[];
    access?: Access[];
    events?: components["schemas"]["EventResponse"][];
  } = {},
): Record<string, Reply> {
  return {
    "GET /api/projects": { json: board.projects ?? PROJECTS },
    "GET /api/tasks": { json: board.tasks ?? TASKS },
    "GET /api/agents": { json: board.agents ?? AGENTS },
    "GET /api/approvals": { json: board.approvals ?? APPROVALS },
    "GET /api/proposals": { json: board.proposals ?? PROPOSALS },
    "GET /api/epics": { json: board.epics ?? EPICS },
    "GET /api/tokens": { json: board.tokens ?? [] },
    "GET /api/events": { json: board.events ?? [] },
    "GET /api/access-requests": { json: board.access ?? [] },
  };
}

export const EMPTY_BOARD = boardRoutes({
  projects: [],
  tasks: [],
  agents: [],
  approvals: [],
  proposals: [],
  epics: [],
});
