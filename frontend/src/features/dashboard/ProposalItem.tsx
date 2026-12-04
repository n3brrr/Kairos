import type { ReactNode } from "react";
import type { components } from "../../api/schema";
import { shortId, timeAgo } from "../../lib/format";
import { messages } from "../../messages";
import type { ProjectDecision } from "./decisions";
import { Item, type Opening } from "./Item";
import { RequestDetails } from "./RequestDetails";
import { ShortId } from "./TaskLine";

const words = messages.dashboard.needs;

export function ProposalItem({
  decision,
  project,
  actions,
  ...opening
}: {
  decision: ProjectDecision;
  project?: components["schemas"]["ProjectResponse"];
  actions: ReactNode;
} & Opening) {
  const { proposal } = decision;
  const name = proposal.title ?? project?.title ?? shortId(proposal.project_id);
  return (
    <Item
      {...opening}
      actions={actions}
      details={() => <RequestDetails decision={decision} project={project} />}
      head={
        <>
          <span className="chip kind">{words.kinds.project}</span>
          <ShortId value={proposal.project_id} />
          <span className="req-title">
            {proposal.target_status
              ? words.changeProject(name, proposal.target_status)
              : words.openProject(name)}
          </span>
        </>
      }
      meta={[
        proposal.requested_by,
        decision.at && timeAgo(decision.at, new Date()),
        words.files(proposal.files.length),
        proposal.area ?? project?.area,
      ]}
      preview={
        <>
          <p className="req-quote clamp" title={proposal.summary}>
            {words.quote(proposal.summary)}
          </p>
          {proposal.files.length > 0 && (
            <div className="req-evidence preview">
              <span className="mono clamp">{proposal.files.join("\n")}</span>
            </div>
          )}
        </>
      }
    />
  );
}
