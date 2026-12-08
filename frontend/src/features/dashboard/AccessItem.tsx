import type { ReactNode } from "react";
import { timeAgo } from "../../lib/format";
import { useNow } from "../../lib/useNow";
import { messages } from "../../messages";
import type { AccessDecision } from "./decisions";
import { Item, type Opening } from "./Item";

const words = messages.dashboard.needs;
const said = words.access;

/**
 * A request for a profile or for more. The owner approves what is shown, so nothing here is cut
 * short and there is nothing to open.
 */
export function AccessItem({
  decision,
  actions,
  ...opening
}: {
  decision: AccessDecision;
  actions: ReactNode;
} & Opening) {
  const { access } = decision;
  const now = useNow();
  const orchestrator = access.agent_kind === "orchestrator";
  const asked: readonly [string, string][] = [
    [said.projects, access.project_ids.join(", ") || said.noneAsked],
    [said.types, access.task_types.join(", ") || said.noneAsked],
  ];
  return (
    <Item
      {...opening}
      itemKey={decision.key}
      actions={actions}
      head={
        <>
          <span className="chip kind">{words.kinds.access}</span>
          {orchestrator && <span className="chip orchestrator">{said.orchestrator}</span>}
          <span className="req-title">
            {access.kind === "widen"
              ? said.widen(access.agent_id)
              : said.enrol[orchestrator ? "orchestrator" : "agent"](access.agent_id)}
          </span>
        </>
      }
      preview={
        <dl className="req-asked">
          {asked.map(([name, value]) => (
            <div key={name}>
              <dt>{name}</dt>
              <dd>{value}</dd>
            </div>
          ))}
          {access.code && (
            <div>
              <dt>{said.code}</dt>
              <dd className="mono">{access.code}</dd>
            </div>
          )}
        </dl>
      }
      impact={orchestrator && <p className="req-holds">{said.orchestratorCan}</p>}
      meta={[decision.at && timeAgo(decision.at, now)]}
    />
  );
}
