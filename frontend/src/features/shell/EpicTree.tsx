import { Link } from "wouter";
import { useEpics, useTasks } from "../../api/queries";
import { shortId } from "../../lib/format";
import { taskPath } from "../../lib/paths";
import { messages } from "../../messages";
import { StatusChip } from "../../ui/chips";
import { Panel } from "../../ui/Panel";

/** On a task's page: the project's epics and their tasks, with this one marked. */
export function EpicTree({ projectId, taskId }: { projectId: string; taskId: string }) {
  const epics = useEpics();
  const tasks = useTasks();
  const own = epics.data?.filter((epic) => epic.project_id === projectId) ?? [];
  if (own.length === 0 || !tasks.data) return null;
  return (
    <Panel title={messages.task.epics.title} className="epic-tree">
      {own.map((epic) => {
        const inside = tasks.data.filter((task) => task.parent_id === epic.id);
        return (
          <div key={epic.id}>
            <p className="group-head">
              <span className="truncate" title={epic.title}>
                {epic.title}
              </span>
              <span>{inside.length}</span>
            </p>
            <ul className="rows">
              {inside.map((task) => (
                <li key={task.id} data-current={task.id === taskId || undefined}>
                  <div className="line">
                    <StatusChip status={task.status} label={false} />
                    <Link
                      href={taskPath(task)}
                      className="tree-link"
                      aria-current={task.id === taskId ? "page" : undefined}
                      title={task.title}
                    >
                      <span className="mono sub">{shortId(task.id)}</span>
                      <span className="truncate">{task.title}</span>
                    </Link>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </Panel>
  );
}
