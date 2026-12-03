import { useId } from "react";
import { openBlockers, statusesOf } from "../../api/blockers";
import { STATUS_ORDER, useApprovals, useProposals, useTasks } from "../../api/queries";
import { messages } from "../../messages";
import { Id } from "../../ui/chips";
import { Loaded } from "../shell/Loaded";
import { PageHeader } from "../shell/PageHeader";

const { dashboard } = messages;

/** Read-only until point 3 builds the decisions queue and the statistics. */
export function DashboardPreview() {
  return (
    <>
      <PageHeader
        crumbs={[{ label: messages.appName }, { label: messages.tabs.dashboard }]}
        icon="dashboard"
        title={messages.tabs.dashboard}
      />
      <NeedsYou />
      <StatusCounts />
    </>
  );
}

function NeedsYou() {
  const heading = useId();
  const approvals = useApprovals();
  const proposals = useProposals();
  const tasks = useTasks();
  // The title comes from the task list when it has arrived; until then the id stands in.
  const titleOf = (taskId: string) =>
    tasks.data?.find((task) => task.id === taskId)?.title ?? taskId;
  // Each list loads (or fails) on its own; "nothing" only when both answered and both are empty.
  const nothing = approvals.data?.length === 0 && proposals.data?.length === 0;
  return (
    <section aria-labelledby={heading} className="panel glass">
      <h2 id={heading}>{dashboard.needsYou}</h2>
      {nothing ? (
        <p className="muted">{dashboard.nothingNeedsYou}</p>
      ) : (
        <>
          <Loaded query={approvals}>
            {(requests) =>
              requests.length > 0 && (
                <ul className="items">
                  {requests.map((request) => (
                    <li key={`${request.task_id}:${request.kind}`}>
                      <span className="item-head">
                        <Id value={request.task_id} />
                        <strong>{titleOf(request.task_id)}</strong>
                      </span>
                      <span className="muted">
                        {dashboard.request(request.kind, request.requested_by)}
                      </span>
                      {request.reason && <span>{request.reason}</span>}
                    </li>
                  ))}
                </ul>
              )
            }
          </Loaded>
          <Loaded query={proposals}>
            {(pending) =>
              pending.length > 0 && (
                <ul className="items">
                  {pending.map((proposal) => (
                    <li key={proposal.id}>
                      <strong>{proposal.title ?? proposal.project_id}</strong>
                      <span className="muted">
                        {dashboard.proposal(
                          proposal.kind,
                          proposal.project_id,
                          proposal.target_status,
                        )}
                      </span>
                      <span>{proposal.summary}</span>
                    </li>
                  ))}
                </ul>
              )
            }
          </Loaded>
        </>
      )}
    </section>
  );
}

function StatusCounts() {
  const heading = useId();
  const tasks = useTasks();
  return (
    <section aria-labelledby={heading} className="panel glass">
      <h2 id={heading}>{dashboard.tasksByStatus}</h2>
      <Loaded query={tasks}>
        {(all) => {
          const statuses = statusesOf(all);
          const blocked = all.filter((task) => openBlockers(task, statuses).length > 0);
          return (
            <ul className="counts">
              {STATUS_ORDER.map((status) => (
                <li key={status} data-status={status}>
                  {messages.count(
                    messages.statuses[status],
                    all.filter((task) => task.status === status).length,
                  )}
                </li>
              ))}
              <li>{dashboard.blocked(blocked.length)}</li>
            </ul>
          );
        }}
      </Loaded>
    </section>
  );
}
