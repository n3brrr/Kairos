/**
 * What a project's page shows and in what order, and how the address says it. Pure functions over
 * the tasks already loaded: they only read.
 */
import { openBlockers } from "../api/blockers";
import { criteriaMet } from "../api/derive";
import { STATUS_ORDER } from "../api/queries";
import type { components } from "../api/schema";

type Schemas = components["schemas"];
type Task = Schemas["TaskResponse"];
type Status = Schemas["Status"];
type Priority = Schemas["Priority"];

export const VIEWS = ["board", "table", "agents"] as const;
export type View = (typeof VIEWS)[number];

export const SORT_KEYS = [
  "created",
  "priority",
  "due",
  "title",
  "id",
  "status",
  "assignee",
  "criteria",
  "labels",
] as const;
export type SortKey = (typeof SORT_KEYS)[number];

export type Filter = {
  status: Status[];
  priority: Priority[];
  /** `""` means unassigned. */
  assignee: string[];
  type: string[];
  label: string[];
  epic: string[];
  blocked: boolean;
};

export type Sort = { key: SortKey; desc: boolean };
export type ViewState = { view: View; filter: Filter; sort: Sort };

export const NO_FILTER: Filter = {
  status: [],
  priority: [],
  assignee: [],
  type: [],
  label: [],
  epic: [],
  blocked: false,
};

export const DEFAULT_VIEW: ViewState = {
  view: "board",
  filter: NO_FILTER,
  sort: { key: "created", desc: false },
};

const PRIORITIES: readonly Priority[] = ["P0", "P1", "P2", "P3"];
const LISTS = ["status", "priority", "assignee", "type", "label", "epic"] as const;

function among<T extends string>(allowed: readonly T[], values: readonly string[]): T[] {
  return values.filter((value): value is T => (allowed as readonly string[]).includes(value));
}

/** An address someone typed or an old one: what it does not say well is left at its default. */
export function parseViewState(search: string): ViewState {
  const params = new URLSearchParams(search);
  return {
    view: among(VIEWS, params.getAll("view"))[0] ?? DEFAULT_VIEW.view,
    filter: {
      status: among(STATUS_ORDER, params.getAll("status")),
      priority: among(PRIORITIES, params.getAll("priority")),
      assignee: params.getAll("assignee"),
      type: params.getAll("type"),
      label: params.getAll("label"),
      epic: params.getAll("epic"),
      blocked: params.get("blocked") === "1",
    },
    sort: {
      key: among(SORT_KEYS, params.getAll("sort"))[0] ?? DEFAULT_VIEW.sort.key,
      desc: params.get("desc") === "1",
    },
  };
}

export function toSearch({ view, filter, sort }: ViewState): string {
  const params = new URLSearchParams();
  if (view !== DEFAULT_VIEW.view) params.set("view", view);
  for (const field of LISTS) for (const value of filter[field]) params.append(field, value);
  if (filter.blocked) params.set("blocked", "1");
  if (sort.key !== DEFAULT_VIEW.sort.key) params.set("sort", sort.key);
  if (sort.desc) params.set("desc", "1");
  return params.toString();
}

export function activeFields(filter: Filter): number {
  return LISTS.filter((field) => filter[field].length > 0).length + (filter.blocked ? 1 : 0);
}

/** Any of the values within a field, every field that has some. */
export function applyFilter(
  tasks: readonly Task[],
  filter: Filter,
  statuses: ReadonlyMap<string, Status>,
): Task[] {
  const one = <T>(chosen: readonly T[], value: T) => chosen.length === 0 || chosen.includes(value);
  return tasks.filter(
    (task) =>
      one(filter.status, task.status) &&
      one(filter.priority, task.priority) &&
      one(filter.assignee, task.assignee ?? "") &&
      one(filter.type, task.type) &&
      one(filter.epic, task.parent_id ?? "") &&
      (filter.label.length === 0 || task.labels.some((label) => filter.label.includes(label))) &&
      (!filter.blocked || openBlockers(task, statuses).length > 0),
  );
}

type Compare = (a: Task, b: Task) => number;

const text = (a: string, b: string) => a.localeCompare(b, "en", { sensitivity: "base" });

// A task with nothing to compare goes last, whichever way the column is sorted.
function missingLast(value: (task: Task) => string, direction: number): Compare {
  return (a, b) => {
    const [left, right] = [value(a), value(b)];
    if (!left || !right) return Number(!left) - Number(!right);
    return direction * text(left, right);
  };
}

function comparer(key: Exclude<SortKey, "created">, direction: number): Compare {
  const turned =
    (compare: Compare): Compare =>
    (a, b) =>
      direction * compare(a, b);
  switch (key) {
    case "priority":
      return turned((a, b) => text(a.priority, b.priority));
    case "due":
      return missingLast((task) => task.due_date ?? "", direction);
    case "title":
      return turned((a, b) => text(a.title, b.title));
    case "id":
      return turned((a, b) => text(a.id, b.id));
    case "status":
      return turned((a, b) => STATUS_ORDER.indexOf(a.status) - STATUS_ORDER.indexOf(b.status));
    case "assignee":
      return missingLast((task) => task.assignee ?? "", direction);
    case "labels":
      return missingLast((task) => task.labels.join(" "), direction);
    case "criteria":
      return turned((a, b) => {
        const [left, right] = [criteriaMet(a), criteriaMet(b)];
        return left.met - right.met || left.total - right.total;
      });
  }
}

/** A new list; ties keep the server's order, which is what `created` means. */
export function applySort(tasks: readonly Task[], { key, desc }: Sort): Task[] {
  if (key === "created") return desc ? [...tasks].reverse() : [...tasks];
  return [...tasks].sort(comparer(key, desc ? -1 : 1));
}
