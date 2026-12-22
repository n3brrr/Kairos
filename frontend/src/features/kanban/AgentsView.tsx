import { useAgents, useTasks } from "../../api/queries";
import type { components } from "../../api/schema";
import { messages } from "../../messages";
import { Avatar } from "../../ui/Avatar";
import { BoardFactsContext, Card, useBoardFacts } from "./Card";
import "./kanban.css";

type Task = components["schemas"]["TaskResponse"];

/** The same cards, a column for each carrier. Nothing is dragged here. */
export function AgentsView({ tasks }: { tasks: readonly Task[] }) {
  const facts = useBoardFacts(useTasks().data ?? []);
  const known = useAgents().data?.map((agent) => agent.id) ?? [];
  const carriers = new Set(tasks.flatMap((task) => (task.assignee ? [task.assignee] : [])));
  // Agent-list order, then whoever the list does not know, then nobody.
  const columns: (string | null)[] = [
    ...known.filter((id) => carriers.has(id)),
    ...[...carriers].filter((id) => !known.includes(id)),
    ...(tasks.some((task) => !task.assignee) ? [null] : []),
  ];
  return (
    <BoardFactsContext.Provider value={facts}>
      <div className="board by-agent">
        {columns.map((id) => {
          const carried = tasks.filter((task) => (task.assignee ?? null) === id);
          const name = id ?? messages.kanban.unassigned;
          return (
            <section key={id ?? ""} className="panel column" aria-label={name}>
              <header>
                <Avatar id={id} />
                <h2 className="truncate" title={name}>
                  {name}
                </h2>
                <span className="column-count">{carried.length}</span>
              </header>
              <ul className="cards">
                {carried.map((task) => (
                  <Card key={task.id} task={task} readOnly byAgent />
                ))}
              </ul>
            </section>
          );
        })}
      </div>
    </BoardFactsContext.Provider>
  );
}
