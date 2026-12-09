import { useState } from "react";
import { Link } from "wouter";
import { STATUS_ORDER, useProjects, useTasks } from "../../api/queries";
import { taskPath } from "../../lib/paths";
import { messages } from "../../messages";
import { Block } from "./Block";

const { dashboard } = messages;

/** One dot is one task. Pointing at a legend entry dims every other status. */
export function StatusBar() {
  const tasks = useTasks();
  const projects = useProjects();
  const [focus, setFocus] = useState<string | null>(null);
  const all = tasks.data ?? [];
  const active = (projects.data ?? []).filter((project) => project.status === "active").length;
  const groups = STATUS_ORDER.map((status) => ({
    status,
    tasks: all.filter((task) => task.status === status),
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
            <div className="taskdots">
              {groups.map(
                ({ status, tasks: inGroup }) =>
                  inGroup.length > 0 && (
                    <span
                      key={status}
                      data-status={status}
                      data-dim={focus !== null && focus !== status ? "" : undefined}
                    >
                      {inGroup.map((task) => (
                        <Link
                          key={task.id}
                          className={`sd ${status}`}
                          href={taskPath(task)}
                          title={`${task.id} · ${task.title} · ${messages.statuses[status]}`}
                          aria-label={`${task.id}, ${task.title}, ${messages.statuses[status]}`}
                        />
                      ))}
                    </span>
                  ),
              )}
            </div>
            <ul className="legend">
              {groups.map(({ status, tasks: inGroup }) => (
                <li key={status}>
                  <button
                    type="button"
                    className="btn sm ghost"
                    onPointerEnter={() => setFocus(status)}
                    onPointerLeave={() => setFocus(null)}
                    onFocus={() => setFocus(status)}
                    onBlur={() => setFocus(null)}
                  >
                    <span className={`st ${status}`} aria-hidden="true" />
                    {messages.statuses[status]}
                    <b>{inGroup.length}</b>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )
      }
    </Block>
  );
}
