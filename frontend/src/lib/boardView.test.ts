import { statusesOf } from "../api/blockers";
import { task } from "../test/board";
import { applyFilter, applySort, DEFAULT_VIEW, parseViewState, toSearch } from "./boardView";

const state = {
  view: "table" as const,
  filter: {
    ...DEFAULT_VIEW.filter,
    status: ["ready" as const, "done" as const],
    priority: ["P0" as const],
    assignee: ["", "a1"],
    type: ["bug"],
    label: ["a,b", "c&d", "with space"],
    epic: ["ui"],
    blocked: true,
  },
  sort: { key: "due" as const, desc: true },
};

describe("the view in the address", () => {
  it("is empty for the defaults and round-trips everything else", () => {
    expect(toSearch(DEFAULT_VIEW)).toBe("");
    expect(parseViewState("")).toEqual(DEFAULT_VIEW);
    expect(parseViewState(toSearch(state))).toEqual(state);
  });

  it("falls back to the defaults on junk", () => {
    expect(parseViewState("view=x&sort=y&priority=P9&status=nope&blocked=maybe")).toEqual(
      DEFAULT_VIEW,
    );
  });
});

const TASKS = [
  task({ id: "b", title: "Beta", priority: "P2", status: "ready", due_date: "2026-12-09" }),
  task({ id: "a", title: "alpha", priority: "P0", labels: ["ui"], assignee: "a1", type: "bug" }),
  task({ id: "c", title: "Gamma", priority: "P2", blocked_by: ["a"], parent_id: "ui" }),
  task({ id: "d", title: "delta", priority: "P1", due_date: "2026-12-05", status: "done" }),
];
const ids = (tasks: readonly { id: string }[]) => tasks.map((t) => t.id).join("");
const only = (filter: Partial<typeof DEFAULT_VIEW.filter>) =>
  ids(applyFilter(TASKS, { ...DEFAULT_VIEW.filter, ...filter }, statusesOf(TASKS)));

describe("filtering", () => {
  it.each([
    [{}, "bacd"],
    [{ status: ["ready", "done"] as ("ready" | "done")[] }, "bd"],
    [{ priority: ["P0" as const] }, "a"],
    [{ assignee: [""] }, "bcd"],
    [{ assignee: ["a1", ""] }, "bacd"],
    [{ type: ["bug"] }, "a"],
    [{ label: ["ui"] }, "a"],
    [{ epic: ["ui"] }, "c"],
    [{ blocked: true }, "c"],
    [{ assignee: [""], priority: ["P2" as const] }, "bc"],
  ])("%j keeps %s", (filter, kept) => {
    expect(only(filter)).toBe(kept);
  });
});

describe("sorting", () => {
  const sorted = (key: Parameters<typeof applySort>[1]["key"], desc = false) =>
    ids(applySort(TASKS, { key, desc }));

  it("keeps the server's order for created, and ties in it", () => {
    expect(sorted("created")).toBe("bacd");
    expect(sorted("created", true)).toBe("dcab");
    expect(sorted("priority")).toBe("adbc");
    expect(sorted("priority", true)).toBe("bcda");
  });

  it("puts the earliest due first and no date last, in both directions", () => {
    expect(sorted("due")).toBe("dbac");
    expect(sorted("due", true)).toBe("bdac");
  });

  it("sorts the other columns", () => {
    expect(sorted("title")).toBe("abdc");
    expect(sorted("id")).toBe("abcd");
    expect(sorted("status")).toBe("acbd");
    expect(sorted("assignee")).toBe("abcd");
    expect(sorted("labels")).toBe("abcd");
    expect(sorted("criteria")).toBe("bacd");
  });
});
