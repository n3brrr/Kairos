import { useAgents, useTasks } from "../../api/queries";
import { messages } from "../../messages";
import { Block } from "../dashboard/Block";
import { PageHeader } from "../shell/PageHeader";
import { AgentWork } from "./AgentWork";
import "../dashboard/dashboard.css";
import "./agents.css";

const { agentsPage: words } = messages;

export function AgentsPage() {
  const agents = useAgents();
  const tasks = useTasks();
  return (
    <>
      <PageHeader
        crumbs={[{ label: messages.appName }, { label: messages.tabs.agents }]}
        title={messages.tabs.agents}
      />
      <Block id="profiles" title={words.profiles} queries={[agents, tasks]}>
        {() =>
          agents.data?.length === 0 ? (
            <p className="muted">{messages.others.noAgents}</p>
          ) : (
            <div className="agents-wrap">
              <table className="table agents-table">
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
                  {agents.data?.map((profile) => (
                    <AgentWork key={profile.id} profile={profile} tasks={tasks.data ?? []} />
                  ))}
                </tbody>
              </table>
            </div>
          )
        }
      </Block>
    </>
  );
}
