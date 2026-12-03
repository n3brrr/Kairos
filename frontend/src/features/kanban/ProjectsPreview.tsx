import { openBlockers, statusesOf } from "../../api/blockers";
import { STATUS_ORDER, useProjects, useTasks } from "../../api/queries";
import type { components } from "../../api/schema";
import { messages } from "../../messages";
import { Avatar, ProjectBadge } from "../../ui/Avatar";
import { Id, PriorityChip, StatusChip } from "../../ui/chips";
import { Loaded } from "../shell/Loaded";
import { NotFound } from "../shell/NotFound";
import { PageHeader } from "../shell/PageHeader";

type Project = components["schemas"]["ProjectResponse"];
type Task = components["schemas"]["TaskResponse"];
type Status = components["schemas"]["Status"];

const { kanban } = messages;
const column = (task: Task) => STATUS_ORDER.indexOf(task.status);

/** Read-only until point 3 builds the project list and the board. */
export function ProjectsPreview() {
  const projects = useProjects();
  return (
    <>
      <PageHeader
        crumbs={[{ label: messages.appName }, { label: messages.tabs.kanban }]}
        icon="kanban"
        title={messages.tabs.kanban}
      />
      <Loaded query={projects}>
        {(list) =>
          list.length === 0 ? (
            <p className="muted">{kanban.noProjects}</p>
          ) : (
            <ProjectPanels projects={list} />
          )
        }
      </Loaded>
    </>
  );
}

/** One project's address, read-only until point 3 builds its board. */
export function ProjectPreviewPage({ projectId }: { projectId: string }) {
  const projects = useProjects();
  return (
    <Loaded query={projects}>
      {(list) => {
        const project = list.find((candidate) => candidate.id === projectId);
        if (!project) return <NotFound />;
        return (
          <>
            <PageHeader
              crumbs={[{ label: messages.tabs.kanban, href: "/kanban" }, { label: project.title }]}
              icon="kanban"
              title={project.title}
            />
            <ProjectPanels projects={[project]} />
          </>
        );
      }}
    </Loaded>
  );
}

function ProjectPanels({ projects }: { projects: Project[] }) {
  const tasks = useTasks();
  return (
    // One loader for the task list, so a failure is said once, not once per project.
    <Loaded query={tasks}>
      {(all) => {
        const statuses = statusesOf(all);
        return projects.map((project) => (
          <ProjectPreview
            key={project.id}
            project={project}
            tasks={all.filter((task) => task.project_id === project.id)}
            statuses={statuses}
          />
        ));
      }}
    </Loaded>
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
    <section aria-label={project.title} className="panel glass">
      <h2>
        <ProjectBadge project={project} />
        {project.title}
      </h2>
      <p className="muted">{kanban.project(project.area, project.status)}</p>
      <ul className="counts">
        {STATUS_ORDER.map((status) => (
          <li key={status} data-status={status}>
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
      <span className="item-meta">
        <Id value={task.id} />
        <PriorityChip priority={task.priority} />
        <StatusChip status={task.status} />
        <span className="assignee">
          <Avatar id={task.assignee} />
          {task.assignee ?? kanban.unassigned}
        </span>
      </span>
      {blockers.length > 0 && <span className="badge">{kanban.blockedBy(blockers)}</span>}
    </li>
  );
}
