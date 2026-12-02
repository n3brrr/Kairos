import { useId } from "react";
import { useAgents } from "../../api/queries";
import { messages } from "../../messages";
import { Loaded, PreviewNote } from "../shell/Loaded";

const { others } = messages;

/** Read-only until point 5 builds the agents and tokens sections. */
export function AgentsPreview() {
  const heading = useId();
  const agents = useAgents();
  return (
    <>
      <h2>{messages.tabs.others}</h2>
      <PreviewNote />
      <section aria-labelledby={heading} className="panel">
        <h3 id={heading}>{others.agents}</h3>
        <Loaded query={agents}>
          {(list) =>
            list.length === 0 ? (
              <p className="muted">{others.noAgents}</p>
            ) : (
              <ul className="items">
                {list.map((agent) => (
                  <li key={agent.id}>
                    <strong>{agent.id}</strong>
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
