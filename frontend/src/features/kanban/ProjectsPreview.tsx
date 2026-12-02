import { openBlockers, statusesOf } from "../../api/blockers";
import { STATUS_ORDER, useProjects, useTasks } from "../../api/queries";
import type { components } from "../../api/schema";
import { messages } from "../../messages";
import { Loaded, PreviewNote } from "../shell/Loaded";

type Project = components["schemas"]["ProjectResponse"];
type Task = components["schemas"]["TaskResponse"];
type Status = components["schemas"]["Status"];

const { kanban } = messages;
const column = (task: Task) => STATUS_ORDER.indexOf(task.status);

/** Read-only until point 2 builds the project list and the board. */
export function ProjectsPreview() {
  const projects = useProjects();
  const tasks = useTasks();
  return (
    <>
      <h2>{messages.tabs.kanban}</h2>
      <PreviewNote />
      <Loaded query={projects}>
        {(list) =>
          list.length === 0 ? (
            <p className="muted">{kanban.noProjects}</p>
          ) : (
            // One loader for the task list, so a failure is said once, not once per project.
            <Loaded query={tasks}>
              {(all) => {
                const statuses = statusesOf(all);
                return list.map((project) => (
                  <ProjectPreview
                    key={project.id}
                    project={project}
                    tasks={all.filter((task) => task.project_id === project.id)}
                    statuses={statuses}
                  />
                ));
              }}
            </Loaded>
          )
        }
      </Loaded>
    </>
  );
}

function ProjectPreview({
  project,
  tasks,
  statuses,
}: {
  project: Project;
  tasks: Task[];
  statuses: ReadonlyMap<string, Status>;
}) {
  // Column order, then priority (P0 first); the sort is stable, so ties keep the server's order.
  const ordered = [...tasks].sort(
    (a, b) => column(a) - column(b) || a.priority.localeCompare(b.priority),
  );
  return (
    <section aria-label={project.title} className="panel">
      <h3>{project.title}</h3>
      <p className="muted">{kanban.project(project.area, project.status)}</p>
      <ul className="counts">
        {STATUS_ORDER.map((status) => (
          <li key={status}>
            {messages.count(
              messages.statuses[status],
              tasks.filter((task) => task.status === status).length,
            )}
          </li>
        ))}
      </ul>
      {ordered.length === 0 ? (
        <p className="muted">{kanban.noTasks}</p>
      ) : (
        <ul className="items">
          {ordered.map((task) => (
            <TaskRow key={task.id} task={task} blockers={openBlockers(task, statuses)} />
          ))}
        </ul>
      )}
    </section>
  );
}

function TaskRow({ task, blockers }: { task: Task; blockers: string[] }) {
  return (
    <li>
      <span className="truncate" title={task.title}>
        {task.title}
      </span>
      <span className="muted">
        {kanban.taskMeta(task.id, task.priority, task.status, task.assignee)}
      </span>
      {blockers.length > 0 && <span className="badge">{kanban.blockedBy(blockers)}</span>}
    </li>
  );
}
