import type { ReactNode } from "react";
import { Link } from "wouter";
import { criteriaMet } from "../../api/derive";
import type { components } from "../../api/schema";
import { duration, shortId, timeAgo } from "../../lib/format";
import { taskPath } from "../../lib/paths";
import { useNow } from "../../lib/useNow";
import { messages } from "../../messages";
import { PriorityChip } from "../../ui/chips";
import type { TaskDecision } from "./decisions";
import { Item, type Opening } from "./Item";
import { RequestDetails } from "./RequestDetails";
import { ShortId } from "./TaskLine";

const words = messages.dashboard.needs;
const together = new Intl.ListFormat("en-GB", { type: "conjunction" });

export function ApprovalItem({
  decision,
  anchor,
  project,
  actions,
  unread,
  ...opening
}: {
  decision: TaskDecision;
  anchor?: string;
  project?: components["schemas"]["ProjectResponse"];
  actions: ReactNode;
  /** Why the task is not here, when the task list has not been read. */
  unread?: ReactNode;
} & Opening) {
  const { request, task, holds, kind } = decision;
  const criteria = task && criteriaMet(task);
  const proven = task?.criteria.find((criterion) => criterion.evidence.length > 0);
  const evidence = proven?.evidence[0];
  const now = useNow();
  return (
    <Item
      {...opening}
      itemKey={decision.key}
      actions={actions}
      id={anchor}
      details={() => <RequestDetails decision={decision} unread={unread !== undefined} />}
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
      preview={
        <>
          {request.reason && (
            <p className="req-quote clamp" title={request.reason}>
              {words.quote(request.reason)}
            </p>
          )}
          {evidence && (
            // Text an agent wrote: never markup, never a link.
            <div className="req-evidence preview">
              <span className="sub">
                {words.evidence(proven.text, evidence.kind, evidence.added_by)}
              </span>
              <span className="mono clamp">{evidence.content}</span>
            </div>
          )}
        </>
      }
      impact={
        unread ??
        (holds.length > 0 && (
          <p className="req-holds">
            {words.holds(together.format(holds.map((held) => shortId(held.id))))}
            {kind === "cancellation" && ` ${words.unblocks}`}
          </p>
        ))
      }
    />
  );
}
