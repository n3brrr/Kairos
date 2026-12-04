import { useState } from "react";
import { useProjects, useTasks } from "../../api/queries";
import type { components } from "../../api/schema";
import { messages } from "../../messages";
import { Icon } from "../../ui/Icon";
import { Loaded } from "../shell/Loaded";
import { NotFound } from "../shell/NotFound";
import { Board } from "./Board";
import { NewTaskDialog } from "./NewTaskDialog";
import { ProjectHeader } from "./ProjectHeader";

type Project = components["schemas"]["ProjectResponse"];

/** `/kanban/:projectId`. */
export function KanbanPage({ projectId }: { projectId: string }) {
  const projects = useProjects();
  return (
    <Loaded query={projects}>
      {(list) => {
        const project = list.find((candidate) => candidate.id === projectId);
        if (!project) return <NotFound />;
        // A new page per project: what one refused, unfolded or was typing stays with it.
        return <ProjectPage key={project.id} project={project} />;
      }}
    </Loaded>
  );
}

function ProjectPage({ project }: { project: Project }) {
  const tasks = useTasks();
  const [creating, setCreating] = useState(false);
  const newTask = () => setCreating(true);
  return (
    <>
      <ProjectHeader
        project={project}
        actions={
          <button type="button" className="btn primary" onClick={newTask}>
            <Icon name="plus" size={16} />
            {messages.kanban.newTask}
          </button>
        }
      />
      <Loaded query={tasks}>
        {(all) => (
          <Board tasks={all.filter((task) => task.project_id === project.id)} onNew={newTask} />
        )}
      </Loaded>
      {creating && (
        <NewTaskDialog
          projectId={project.id}
          onClose={() => setCreating(false)}
          onCreated={() => setCreating(false)}
        />
      )}
    </>
  );
}
