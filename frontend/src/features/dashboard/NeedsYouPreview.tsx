import { pendingCount } from "../../api/derive";
import { useApprovals, useProposals, useTasks } from "../../api/queries";
import { messages } from "../../messages";
import { Id } from "../../ui/chips";
import { Block } from "./Block";

const { dashboard } = messages;

/** Today's read-only list, until the decisions arrive. */
export function NeedsYouPreview() {
  const approvals = useApprovals();
  const proposals = useProposals();
  const tasks = useTasks();
  // The title comes from the task list when it has arrived; until then the id stands in.
  const titleOf = (taskId: string) =>
    tasks.data?.find((task) => task.id === taskId)?.title ?? taskId;
  // Each list loads (or fails) on its own; "nothing" only when both answered and both are empty.
  const nothing = approvals.data?.length === 0 && proposals.data?.length === 0;
  const requests = approvals.data ?? [];
  const pending = proposals.data ?? [];
  return (
    <Block
      id="needs"
      title={dashboard.needsYou}
      count={<span className="block-count">{pendingCount(requests, pending)}</span>}
      queries={[approvals, proposals]}
      partial
    >
      {() =>
        nothing ? (
          <p className="muted">{dashboard.nothingNeedsYou}</p>
        ) : (
          <>
            {requests.length > 0 && (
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
            )}
            {pending.length > 0 && (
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
            )}
          </>
        )
      }
    </Block>
  );
}
