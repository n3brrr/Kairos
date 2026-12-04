import type { ReactNode } from "react";
import { useEpics, useTasks } from "../../api/queries";
import type { components } from "../../api/schema";
import { messages } from "../../messages";
import { PageHeader } from "../shell/PageHeader";
import "./kanban.css";

type Project = components["schemas"]["ProjectResponse"];

const { kanban } = messages;

/** The top of a project's page: the way back, its name and what it holds. */
export function ProjectHeader({ project, actions }: { project: Project; actions?: ReactNode }) {
  const tasks = useTasks().data?.filter((task) => task.project_id === project.id);
  // A count that was not read is not shown: no guessed number.
  const epics = useEpics().data?.filter((epic) => epic.project_id === project.id);
  return (
    <PageHeader
      crumbs={[{ label: messages.tabs.kanban, href: "/kanban" }, { label: project.title }]}
      actions={actions}
      title={project.title}
      summary={
        <span className="project-meta">
          <span>
            {kanban.area}{" "}
            <span className="value truncate" title={project.area}>
              {project.area}
            </span>
          </span>
          <span>
            {kanban.status}{" "}
            <span className="value" data-status={project.status}>
              {kanban.projectStatus(project.status)}
            </span>
          </span>
          {tasks && <span>{kanban.holds(tasks.length, epics?.length ?? null)}</span>}
        </span>
      }
    />
  );
}
