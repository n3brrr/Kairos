import { Link } from "wouter";
import { STATUS_ORDER, useProjects, useTasks } from "../../api/queries";
import type { components } from "../../api/schema";
import { projectPath } from "../../lib/paths";
import { messages } from "../../messages";
import { ProjectBadge } from "../../ui/Avatar";
import { Loaded } from "../shell/Loaded";
import { PageHeader } from "../shell/PageHeader";
import "./kanban.css";

type Project = components["schemas"]["ProjectResponse"];
type Task = components["schemas"]["TaskResponse"];

const { kanban } = messages;

/** `/kanban`: every project, how many tasks it has in each column, and the way to its board. */
export function ProjectList() {
  const projects = useProjects();
  const tasks = useTasks().data;
  return (
    <>
      <PageHeader
        crumbs={[{ label: messages.appName }, { label: messages.tabs.kanban }]}
        title={messages.tabs.kanban}
        summary={
          projects.data && tasks ? kanban.overview(projects.data.length, tasks.length) : undefined
        }
      />
      <Loaded query={projects}>
        {(list) =>
          list.length === 0 ? (
            <p className="empty">{kanban.noProjects}</p>
          ) : (
            <Projects projects={list} />
          )
        }
      </Loaded>
    </>
  );
}

function Projects({ projects }: { projects: Project[] }) {
  const tasks = useTasks();
  return (
    // One loader for the task list, so a failure is said once, not once per project.
    <Loaded query={tasks}>
      {(all) => (
        <div className="projects">
          {projects.map((project) => (
            <ProjectCard
              key={project.id}
              project={project}
              tasks={all.filter((task) => task.project_id === project.id)}
            />
          ))}
        </div>
      )}
    </Loaded>
  );
}

/** The whole card is the title's link. A dot is a task; the list under them says it in words. */
function ProjectCard({ project, tasks }: { project: Project; tasks: Task[] }) {
  const groups = STATUS_ORDER.map((status) => ({
    status,
    tasks: tasks.filter((task) => task.status === status),
  }));
  return (
    <section aria-label={project.title} className="panel surface project-card">
      <h2>
        <ProjectBadge project={project} />
        <Link href={projectPath(project.id)}>{project.title}</Link>
        <span className="project-total">{kanban.holds(tasks.length, null)}</span>
      </h2>
      <p className="muted truncate" title={project.area}>
        {kanban.project(project.area, project.status)}
      </p>
      <div className="taskdots" aria-hidden="true">
        {groups.map(
          ({ status, tasks: inGroup }) =>
            inGroup.length > 0 && (
              <span key={status}>
                {inGroup.map((task) => (
                  <i key={task.id} className={`sd ${status}`} />
                ))}
              </span>
            ),
        )}
      </div>
      <ul className="legend">
        {groups.map(({ status, tasks: inGroup }) => (
          <li key={status} className={`st ${status}`} data-zero={inGroup.length === 0}>
            {messages.count(messages.statuses[status], inGroup.length)}
          </li>
        ))}
      </ul>
    </section>
  );
}
