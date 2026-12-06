import { useId } from "react";
import { Link } from "wouter";
import { useEpics, useTasks } from "../../api/queries";
import { shortId } from "../../lib/format";
import { taskPath } from "../../lib/paths";
import { messages } from "../../messages";

const PATTERN = /^\/kanban\/([^/]+)\/tasks\/([^/?#]+)/;

/** On a task's page: the project's epics and their tasks, with this one marked. */
export function EpicTree({ location }: { location: string }) {
  const heading = useId();
  const epics = useEpics();
  const tasks = useTasks();
  const match = PATTERN.exec(location);
  if (!match) return null;
  const [, projectId, taskId] = match;
  const own = epics.data?.filter((epic) => epic.project_id === projectId) ?? [];
  if (own.length === 0 || !tasks.data) return null;
  return (
    <section className="side-list epic-tree" aria-labelledby={heading}>
      <h2 id={heading} className="side-label">
        {messages.task.epics.title}
      </h2>
      {own.map((epic) => (
        <div key={epic.id} className="epic-branch">
          <span className="side-meta epic-name truncate" title={epic.title}>
            {epic.title}
          </span>
          <ul>
            {tasks.data
              .filter((task) => task.parent_id === epic.id)
              .map((task) => (
                <li key={task.id}>
                  <Link
                    href={taskPath(task)}
                    className="side-link"
                    aria-current={task.id === taskId ? "page" : undefined}
                    title={task.title}
                  >
                    <span className="mono side-meta">{shortId(task.id)}</span>
                    <span className="grow truncate">{task.title}</span>
                  </Link>
                </li>
              ))}
          </ul>
        </div>
      ))}
    </section>
  );
}
