/** The letters a project or an agent gets from its id. Never a color: color is state, not identity. */

export function initials(id: string): string {
  return [...id].slice(0, 2).join("").toUpperCase();
}
