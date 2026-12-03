import type { components } from "../api/schema";
import { colorFor, initials } from "../lib/identity";
import { messages } from "../messages";
import "./ui.css";

/** An assignee's square of initials; a dash for nobody. */
export function Avatar({ id }: { id: string | null }) {
  if (id === null) return <span className="avatar none">{messages.noValue}</span>;
  return (
    <span className="avatar" role="img" aria-label={id} title={id}>
      {initials(id)}
    </span>
  );
}

export function ProjectBadge({ project }: { project: components["schemas"]["ProjectResponse"] }) {
  return (
    <span className="project-badge" style={{ background: colorFor(project.id) }} aria-hidden="true">
      {[...project.title][0]?.toUpperCase()}
    </span>
  );
}
