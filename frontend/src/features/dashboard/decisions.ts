/** What waits for the owner, in the order to take it. Display only: nothing here decides. */
import { blockerGroups } from "../../api/derive";
import type { components } from "../../api/schema";

type Schemas = components["schemas"];
type Task = Schemas["TaskResponse"];
type Approval = Schemas["ApprovalResponse"];
type Proposal = Schemas["ProposalResponse"];
type Access = Schemas["AccessRequestResponse"];

type Shared = {
  key: string;
  /** The task, the project or the agent it is about. */
  subject: string;
  /** The open tasks that wait for it. */
  holds: Task[];
  at: string | null;
};
export type TaskDecision = Shared & {
  kind: Schemas["RequestKind"];
  request: Approval;
  task: Task | undefined;
};
export type ProjectDecision = Shared & { kind: "project"; proposal: Proposal };
export type AccessDecision = Shared & { kind: "access"; access: Access };
export type Decision = TaskDecision | ProjectDecision | AccessDecision;

const PRIORITIES: readonly Schemas["Priority"][] = ["P0", "P1", "P2", "P3"];

// After the priorities: a task the list does not have, then a project or an access request.
function rank(decision: Decision): number {
  if (decision.kind === "project" || decision.kind === "access") return PRIORITIES.length + 1;
  return decision.task ? PRIORITIES.indexOf(decision.task.priority) : PRIORITIES.length;
}

const asked = (decision: Decision) =>
  decision.at ? Date.parse(decision.at) : Number.MAX_SAFE_INTEGER;

export function decisions(
  approvals: readonly Approval[],
  proposals: readonly Proposal[],
  tasks: readonly Task[],
  access: readonly Access[] = [],
): Decision[] {
  const groups = blockerGroups(tasks);
  const requests: Decision[] = approvals.map((request) => ({
    key: `${request.kind}:${request.task_id}`,
    kind: request.kind,
    subject: request.task_id,
    holds: groups.find((group) => group.blocker === request.task_id)?.waiting ?? [],
    at: request.requested_at ?? null,
    request,
    task: tasks.find((task) => task.id === request.task_id),
  }));
  const projects: Decision[] = proposals.map((proposal) => ({
    key: `project:${proposal.id}`,
    kind: "project",
    subject: proposal.project_id,
    holds: [],
    at: proposal.requested_at ?? null,
    proposal,
  }));
  const agents: Decision[] = access.map((one) => ({
    key: `access:${one.id}`,
    kind: "access",
    subject: one.agent_id,
    holds: [],
    at: one.requested_at,
    access: one,
  }));
  return [...requests, ...projects, ...agents].sort(
    (a, b) => b.holds.length - a.holds.length || rank(a) - rank(b) || asked(a) - asked(b),
  );
}
