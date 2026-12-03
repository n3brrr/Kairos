/** The letters and color a project or an agent gets from its id (design §5.2). */

const COLORS = 6;

export function initials(id: string): string {
  return [...id].slice(0, 2).join("").toUpperCase();
}

export function colorFor(id: string): string {
  let hash = 0;
  for (const char of id) hash = (hash * 31 + (char.codePointAt(0) ?? 0)) >>> 0;
  return `var(--palette-${(hash % COLORS) + 1})`;
}
