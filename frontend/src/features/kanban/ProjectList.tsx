import { Link } from "wouter";
import { STATUS_ORDER, useProjects, useTasks } from "../../api/queries";
import type { components } from "../../api/schema";
import { projectPath } from "../../lib/paths";
import { messages } from "../../messages";
import { ProjectBadge } from "../../ui/Avatar";
import { Loaded } from "../shell/Loaded";
import { PageHeader } from "../shell/PageHeader";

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
            <p className="muted">{kanban.noProjects}</p>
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
      {(all) =>
        projects.map((project) => (
          <ProjectCard
            key={project.id}
            project={project}
            tasks={all.filter((task) => task.project_id === project.id)}
          />
        ))
      }
    </Loaded>
  );
}

function ProjectCard({ project, tasks }: { project: Project; tasks: Task[] }) {
  return (
    <section aria-label={project.title} className="panel surface">
      <h2>
        <ProjectBadge project={project} />
        <Link href={projectPath(project.id)}>{project.title}</Link>
      </h2>
      <p className="muted truncate" title={project.area}>
        {kanban.project(project.area, project.status)}
      </p>
      <ul className="counts">
        {STATUS_ORDER.map((status) => {
          const count = tasks.filter((task) => task.status === status).length;
          return (
            <li key={status} data-zero={count === 0}>
              <span className={`sd ${status}`} aria-hidden="true" />
              {messages.count(messages.statuses[status], count)}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
