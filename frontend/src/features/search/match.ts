/** What the search palette finds, in the lists already loaded. It only reads. */
import type { components } from "../../api/schema";
import { agentsPath, projectPath, taskPath } from "../../lib/paths";

type Schemas = components["schemas"];

export type Result = {
  kind: "task" | "project" | "agent";
  id: string;
  title: string;
  href: string;
};

const LIMIT = 20;
const ID = 0;
const TITLE = 1;
const LABEL = 2;

export function search(
  query: string,
  data: {
    tasks: readonly Schemas["TaskResponse"][];
    projects: readonly Schemas["ProjectResponse"][];
    agents: readonly Schemas["AgentResponse"][];
  },
): Result[] {
  const wanted = query.trim().toLowerCase();
  if (!wanted) return [];
  const rank = (id: string, title: string, labels: readonly string[] = []) => {
    if (id.toLowerCase().startsWith(wanted)) return ID;
    if (title.toLowerCase().includes(wanted)) return TITLE;
    return labels.some((label) => label.toLowerCase().includes(wanted)) ? LABEL : null;
  };
  const found: { at: number; result: Result }[] = [];
  const add = (at: number | null, result: Result) => {
    if (at !== null) found.push({ at, result });
  };
  for (const task of data.tasks) {
    add(rank(task.id, task.title, task.labels), {
      kind: "task",
      id: task.id,
      title: task.title,
      href: taskPath(task),
    });
  }
  for (const project of data.projects) {
    add(rank(project.id, project.title), {
      kind: "project",
      id: project.id,
      title: project.title,
      href: projectPath(project.id),
    });
  }
  for (const agent of data.agents) {
    add(rank(agent.id, agent.id), {
      kind: "agent",
      id: agent.id,
      title: agent.id,
      href: agentsPath,
    });
  }
  return found
    .sort((a, b) => a.at - b.at)
    .slice(0, LIMIT)
    .map((entry) => entry.result);
}
