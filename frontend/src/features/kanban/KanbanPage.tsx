import { useProjects } from "../../api/queries";
import { Loaded } from "../shell/Loaded";
import { NotFound } from "../shell/NotFound";
import { ProjectHeader } from "./ProjectHeader";

/** `/kanban/:projectId`. */
export function KanbanPage({ projectId }: { projectId: string }) {
  const projects = useProjects();
  return (
    <Loaded query={projects}>
      {(list) => {
        const project = list.find((candidate) => candidate.id === projectId);
        if (!project) return <NotFound />;
        return <ProjectHeader project={project} />;
      }}
    </Loaded>
  );
}
