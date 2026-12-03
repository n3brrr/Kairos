import { useId } from "react";
import { useAgents } from "../../api/queries";
import { messages } from "../../messages";
import { Avatar } from "../../ui/Avatar";
import { Loaded } from "../shell/Loaded";
import { PageHeader } from "../shell/PageHeader";

const { others } = messages;

/** Read-only until point 5 builds the agents and tokens sections. */
export function AgentsPreview() {
  const heading = useId();
  const agents = useAgents();
  return (
    <>
      <PageHeader
        crumbs={[{ label: messages.appName }, { label: messages.tabs.others }]}
        icon="others"
        title={messages.tabs.others}
        summary={messages.preview.note}
      />
      <section aria-labelledby={heading} className="panel glass">
        <h2 id={heading}>{others.agents}</h2>
        <Loaded query={agents}>
          {(list) =>
            list.length === 0 ? (
              <p className="muted">{others.noAgents}</p>
            ) : (
              <ul className="items">
                {list.map((agent) => (
                  <li key={agent.id}>
                    <span className="item-head">
                      <Avatar id={agent.id} />
                      <strong>{agent.id}</strong>
                    </span>
                    <span className="muted">
                      {others.agentMeta(
                        agent.kind,
                        agent.allowed_task_types,
                        agent.allowed_project_ids,
                        agent.queue_limit,
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            )
          }
        </Loaded>
      </section>
    </>
  );
}
