import { Link } from "wouter";
import { criteriaMet } from "../../api/derive";
import type { components } from "../../api/schema";
import { duration, shortId, timeAgo } from "../../lib/format";
import { taskPath } from "../../lib/paths";
import { messages } from "../../messages";
import { PriorityChip } from "../../ui/chips";
import type { TaskDecision } from "./decisions";
import { Item } from "./Item";
import { ShortId } from "./TaskLine";

const words = messages.dashboard.needs;
const together = new Intl.ListFormat("en-GB", { type: "conjunction" });

export function ApprovalItem({
  decision,
  anchor,
  project,
}: {
  decision: TaskDecision;
  anchor?: string;
  project?: components["schemas"]["ProjectResponse"];
}) {
  const { request, task, holds, kind } = decision;
  const criteria = task && criteriaMet(task);
  const proven = task?.criteria.find((criterion) => criterion.evidence.length > 0);
  const evidence = proven?.evidence[0];
  const now = new Date();
  return (
    <Item
      id={anchor}
      head={
        <>
          <span className="chip kind">{words.kinds[kind]}</span>
          {task && <PriorityChip priority={task.priority} />}
          <ShortId value={request.task_id} />
          {task && (
            <Link className="req-title" href={taskPath(task)}>
              {task.title}
            </Link>
          )}
        </>
      }
      meta={[
        request.requested_by,
        decision.at && timeAgo(decision.at, now),
        kind === "cancellation" &&
          task?.status_since &&
          words.running(task.status, duration(task.status_since, now)),
        criteria && words.criteria(criteria.met, criteria.total),
        task && (project?.title ?? shortId(task.project_id)),
      ]}
    >
      {request.reason && (
        <p className="req-quote clamp" title={request.reason}>
          {words.quote(request.reason)}
        </p>
      )}
      {evidence && (
        // Text an agent wrote: never markup, never a link.
        <div className="req-evidence">
          <span className="sub">
            {words.evidence(proven.text, evidence.kind, evidence.added_by)}
          </span>
          <span className="mono clamp">{evidence.content}</span>
        </div>
      )}
      {holds.length > 0 && (
        <p className="req-holds">
          {words.holds(together.format(holds.map((held) => shortId(held.id))))}
          {kind === "cancellation" && ` ${words.unblocks}`}
        </p>
      )}
    </Item>
  );
}
