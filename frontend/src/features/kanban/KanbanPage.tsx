import { useProjects, useTasks } from "../../api/queries";
import { Loaded } from "../shell/Loaded";
import { NotFound } from "../shell/NotFound";
import { Board } from "./Board";
import { ProjectHeader } from "./ProjectHeader";

/** `/kanban/:projectId`. */
export function KanbanPage({ projectId }: { projectId: string }) {
  const projects = useProjects();
  return (
    <Loaded query={projects}>
      {(list) => {
        const project = list.find((candidate) => candidate.id === projectId);
        if (!project) return <NotFound />;
        return (
          <>
            <ProjectHeader project={project} />
            {/* A new board per project: what one refused or unfolded stays with it. */}
            <ProjectBoard key={project.id} projectId={project.id} />
          </>
        );
      }}
    </Loaded>
  );
}

function ProjectBoard({ projectId }: { projectId: string }) {
  const tasks = useTasks();
  return (
    <Loaded query={tasks}>
      {(all) => <Board tasks={all.filter((task) => task.project_id === projectId)} />}
    </Loaded>
  );
}
