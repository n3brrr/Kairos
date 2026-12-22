import { queueUsed } from "../../api/derive";
import { useProjects, useTasks, useTokens } from "../../api/queries";
import type { components } from "../../api/schema";
import { messages } from "../../messages";
import { Avatar } from "../../ui/Avatar";
import { Meter } from "../../ui/Meter";
import { ALL_TYPES } from "./RegisterAgentDialog";

type Agent = components["schemas"]["AgentResponse"];

const { others: words } = messages;

const scope = (items: readonly string[]) => (items.length > 0 ? items.join(", ") : words.none);

function types(agent: Agent): string {
  const held = ALL_TYPES.every((type) => agent.allowed_task_types.includes(type));
  return held ? words.all : scope(agent.allowed_task_types);
}

function Queue({ used, limit }: { used: number; limit: number }) {
  return (
    <span className="queue">
      <Meter done={used} total={limit} label={messages.agentsPage.slotsLabel(used, limit)} />
      {words.queue(used, limit)}
    </span>
  );
}

export function AgentTable({ agents }: { agents: readonly Agent[] }) {
  const tasks = useTasks();
  const tokens = useTokens();
  const projects = useProjects();
  const title = (id: string) => projects.data?.find((project) => project.id === id)?.title ?? id;
  return (
    <div className="others-wrap">
      <table className="table others-table">
        <thead>
          <tr>
            {Object.values(words.columns).map((column) => (
              <th key={column} scope="col">
                {column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {agents.map((agent) => (
            <tr key={agent.id}>
              <td>
                <span className="who">
                  <Avatar id={agent.id} />
                  {agent.id}
                </span>
              </td>
              <td>
                <span className="chip kind">{messages.agentsPage.kind(agent.kind)}</span>
              </td>
              <td>{types(agent)}</td>
              <td>{scope(agent.allowed_project_ids.map(title))}</td>
              <td>
                {agent.kind !== "agent"
                  ? words.none
                  : tasks.data && (
                      <Queue used={queueUsed(agent.id, tasks.data)} limit={agent.queue_limit} />
                    )}
              </td>
              {/* Unread tokens are blank, not zero: zero would be a claim. */}
              <td>
                {tokens.data?.filter((t) => t.agent_id === agent.id && t.revoked_at === null)
                  .length ?? null}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
