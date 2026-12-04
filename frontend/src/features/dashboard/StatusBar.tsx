import { STATUS_ORDER, useProjects, useTasks } from "../../api/queries";
import { messages } from "../../messages";
import { Block } from "./Block";

const { dashboard } = messages;

export function StatusBar() {
  const tasks = useTasks();
  const projects = useProjects();
  const all = tasks.data ?? [];
  const active = (projects.data ?? []).filter((project) => project.status === "active").length;
  const counts = STATUS_ORDER.map((status) => ({
    status,
    count: all.filter((task) => task.status === status).length,
  }));
  return (
    <Block
      id="by-status"
      title={dashboard.tasksByStatus}
      note={all.length > 0 && dashboard.statusSummary(all.length, active)}
      queries={[tasks, projects]}
    >
      {() =>
        all.length === 0 ? (
          <p className="muted">{dashboard.noTasks}</p>
        ) : (
          <div className="by-status">
            <div className="bar" role="img" aria-label={dashboard.barLabel}>
              {counts.map(
                ({ status, count }) =>
                  count > 0 && (
                    <i
                      key={status}
                      data-status={status}
                      style={{ flexGrow: count }}
                      title={messages.count(messages.statuses[status], count)}
                    />
                  ),
              )}
            </div>
            <ul className="legend">
              {counts.map(({ status, count }) => (
                <li key={status}>
                  <span className="sw" data-status={status} />
                  {messages.statuses[status]}
                  <b>{count}</b>
                </li>
              ))}
            </ul>
          </div>
        )
      }
    </Block>
  );
}
