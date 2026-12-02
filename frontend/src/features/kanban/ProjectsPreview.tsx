import type { UseQueryResult } from "@tanstack/react-query";
import { STATUS_ORDER, useProjects, useTasks } from "../../api/queries";
import type { components } from "../../api/schema";
import { messages } from "../../messages";
import { Loaded, PreviewNote } from "../shell/Loaded";

type Project = components["schemas"]["ProjectResponse"];
type Task = components["schemas"]["TaskResponse"];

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
            list.map((project) => (
              <ProjectPreview key={project.id} project={project} tasks={tasks} />
            ))
          )
        }
      </Loaded>
    </>
  );
}

function ProjectPreview({ project, tasks }: { project: Project; tasks: UseQueryResult<Task[]> }) {
  return (
    <section aria-label={project.title} className="panel">
      <h3>{project.title}</h3>
      <p className="muted">{kanban.project(project.area, project.status)}</p>
      <Loaded query={tasks}>
        {(all) => {
          // Column order, then priority (P0 first); the sort is stable, so ties keep the server's order.
          const mine = all
            .filter((task) => task.project_id === project.id)
            .sort((a, b) => column(a) - column(b) || a.priority.localeCompare(b.priority));
          return (
            <>
              <ul className="counts">
                {STATUS_ORDER.map((status) => (
                  <li key={status}>
                    {messages.count(
                      messages.statuses[status],
                      mine.filter((task) => task.status === status).length,
                    )}
                  </li>
                ))}
              </ul>
              {mine.length === 0 ? (
                <p className="muted">{kanban.noTasks}</p>
              ) : (
                <ul className="items">
                  {mine.map((task) => (
                    <TaskRow key={task.id} task={task} />
                  ))}
                </ul>
              )}
            </>
          );
        }}
      </Loaded>
    </section>
  );
}

function TaskRow({ task }: { task: Task }) {
  return (
    <li>
      <span className="truncate" title={task.title}>
        {task.title}
      </span>
      <span className="muted">
        {kanban.taskMeta(task.id, task.priority, task.status, task.assignee)}
      </span>
      {task.blocked_by.length > 0 && (
        <span className="badge">{kanban.blockedBy(task.blocked_by)}</span>
      )}
    </li>
  );
}
