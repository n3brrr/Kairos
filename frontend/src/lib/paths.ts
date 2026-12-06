/**
 * Addresses inside the app. An id is URL-safe by the server's rule (letters, digits, `._:-`), so it
 * goes in as it is: a percent-encoded colon would reach the route as `%3A`, which the router does
 * not turn back.
 */
export const projectPath = (projectId: string): string => `/kanban/${projectId}`;

export const agentsPath = "/agents";

/** A task's own page, under its project. */
export const taskPath = (task: { id: string; project_id: string }): string =>
  `${projectPath(task.project_id)}/tasks/${task.id}`;
