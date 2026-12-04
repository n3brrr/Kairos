import { screen, within } from "@testing-library/react";
import { dueSoon, unstarted, urgentTasks } from "../../api/derive";
import { messages } from "../../messages";
import { boardRoutes, EMPTY_BOARD, task } from "../../test/board";
import { mockFetch } from "../../test/mockFetch";
import { renderApp, SESSION } from "../../test/renderApp";

const { dashboard } = messages;
const TODAY = new Date(2026, 11, 4, 23, 30);
const ids = (tasks: readonly { id: string }[]) => tasks.map((t) => t.id);

describe("what the side cards pick", () => {
  it("takes the open P0 then the open P1", () => {
    const tasks = [
      task({ id: "a", title: "a", priority: "P1" }),
      task({ id: "b", title: "b", priority: "P0", status: "done" }),
      task({ id: "c", title: "c", priority: "P0" }),
      task({ id: "d", title: "d", priority: "P2" }),
      task({ id: "e", title: "e", priority: "P0", status: "cancelled" }),
    ];
    expect(ids(urgentTasks(tasks))).toEqual(["c", "a"]);
  });

  it("takes what is due within seven days, the most overdue first", () => {
    const due = (id: string, due_date: string, status?: "done") =>
      task({ id, title: id, due_date, ...(status && { status }) });
    const tasks = [
      due("in7", "2026-12-11"),
      due("in8", "2026-12-12"),
      due("late", "2026-11-01"),
      due("today", "2026-12-04"),
      due("closed", "2026-12-05", "done"),
      task({ id: "none", title: "none" }),
    ];
    expect(ids(dueSoon(tasks, TODAY))).toEqual(["late", "today", "in7"]);
  });

  it("finds the open tasks without criteria, and the ready ones without an agent", () => {
    const criteria = [{ id: "c", text: "c", evidence: [] }];
    const tasks = [
      task({ id: "bare", title: "bare" }),
      task({ id: "gone", title: "gone", status: "done" }),
      task({ id: "free", title: "free", status: "ready", criteria }),
      task({ id: "taken", title: "taken", status: "ready", criteria, assignee: "a1" }),
    ];
    const found = unstarted(tasks);
    expect(ids(found.noCriteria)).toEqual(["bare"]);
    expect(ids(found.readyUnassigned)).toEqual(["free"]);
  });
});

function open(board: Parameters<typeof boardRoutes>[0] = {}, routes = {}) {
  mockFetch({ "GET /api/session": { json: SESSION }, ...boardRoutes(board), ...routes });
  return renderApp("/");
}
const region = (name: string) => screen.findByRole("region", { name });
const many = (
  count: number,
  fields: Parameters<typeof task>[0] extends infer F ? Partial<F> : never,
) => Array.from({ length: count }, (_, n) => task({ id: `m${n}`, title: `Task ${n}`, ...fields }));

it("shows an urgent task with who has it and its epic", async () => {
  open({
    tasks: [
      task({ id: "t06", title: "Fix it", priority: "P0", status: "in_progress", assignee: "a1" }),
      task({ id: "t02", title: "Export", priority: "P1", parent_id: "ui" }),
    ],
  });
  const card = within(await region(dashboard.urgent.title));
  const first = (await card.findByRole("link", { name: "Fix it" })).closest("li");
  expect(first).toHaveTextContent("P0");
  expect(first).toHaveTextContent(messages.statuses.in_progress);
  expect(first).toHaveTextContent("a1");
  expect(await card.findByText(`${messages.kanban.unassigned} · Owner UI`)).toBeInTheDocument();
  expect(card.getByText(dashboard.urgent.noneDue)).toBeInTheDocument();
});

it("lists a task once: an urgent one carries its due day and stays out of the due group", async () => {
  open({ tasks: [task({ id: "t02", title: "Export", priority: "P1", due_date: "2000-01-05" })] });
  const card = within(await region(dashboard.urgent.title));
  const row = (await card.findByRole("link", { name: "Export" })).closest("li");
  expect(card.getAllByRole("link", { name: "Export" })).toHaveLength(1);
  expect(row).toHaveTextContent(dashboard.urgent.overdue("5 Jan"));
  expect(card.getByText(dashboard.urgent.noOtherDue)).toBeInTheDocument();
});

it("keeps the rows when the epics cannot be read", async () => {
  open(
    { tasks: [task({ id: "t02", title: "Export", priority: "P1", parent_id: "ui" })] },
    { "GET /api/epics": { status: 500, text: "boom" } },
  );
  const card = within(await region(dashboard.urgent.title));
  expect(await card.findByRole("link", { name: "Export" })).toBeInTheDocument();
  expect(card.queryByText(/Owner UI/)).not.toBeInTheDocument();
});

it("lists five per group and counts the rest, as text", async () => {
  open({ tasks: many(8, { priority: "P0" }) });
  const card = within(await region(dashboard.urgent.title));
  expect(await card.findByText(dashboard.more(3))).toBeInTheDocument();
  expect(card.getAllByRole("listitem")).toHaveLength(5);
  expect(card.queryByRole("button", { name: dashboard.more(3) })).not.toBeInTheDocument();
});

it("groups the blocked under their blockers: three of them, four tasks each", async () => {
  const blockers = ["b1", "b2", "b3", "b4"];
  const tasks = [
    ...many(6, { blocked_by: ["b1"] }),
    ...blockers
      .slice(1)
      .map((blocker) =>
        task({ id: `w-${blocker}`, title: `waits ${blocker}`, blocked_by: [blocker] }),
      ),
    task({ id: "b1", title: "The root", status: "in_progress" }),
  ];
  open({ tasks });
  const card = within(await region(dashboard.blockedCard.title));
  expect(await card.findByText(dashboard.blockedCard.holds(6))).toBeInTheDocument();
  expect(card.getByRole("link", { name: "The root" })).toBeInTheDocument();
  expect(card.getAllByText(dashboard.blockedCard.unknown)).toHaveLength(2);
  expect(card.getByText(dashboard.more(2))).toBeInTheDocument();
  expect(card.getByText(dashboard.more(1))).toBeInTheDocument();
});

it("lists what no agent has started, and says a project is paused", async () => {
  open({
    tasks: [
      task({ id: "l1", title: "Lab idea", project_id: "lab" }),
      ...many(5, {}),
      task({ id: "x", title: "stray", project_id: "ghost", status: "ready" }),
    ],
  });
  const card = within(await region(dashboard.unstartedCard.title));
  expect((await card.findByRole("link", { name: "Lab idea" })).closest("li")).toHaveTextContent(
    dashboard.unstartedCard.paused("Lab"),
  );
  expect(card.getByText(dashboard.more(4))).toBeInTheDocument();
  expect(card.getByRole("link", { name: "stray" })).toBeInTheDocument();
});

it("says each card is empty in its own words", async () => {
  mockFetch({ "GET /api/session": { json: SESSION }, ...EMPTY_BOARD });
  renderApp("/");
  const urgent = within(await region(dashboard.urgent.title));
  expect(await urgent.findByText(dashboard.urgent.none)).toBeInTheDocument();
  expect(urgent.getByText(dashboard.urgent.noneDue)).toBeInTheDocument();
  const blocked = within(await region(dashboard.blockedCard.title));
  expect(await blocked.findByText(dashboard.blockedCard.none)).toBeInTheDocument();
  const unstartedCard = within(await region(dashboard.unstartedCard.title));
  expect(await unstartedCard.findAllByText(dashboard.unstartedCard.none)).toHaveLength(2);
});
