/** What the design audit of the Dashboard pinned. */
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { messages } from "../../messages";
import { boardRoutes, task } from "../../test/board";
import { mockFetch } from "../../test/mockFetch";
import { renderApp, SESSION } from "../../test/renderApp";
import { activityRows } from "./activity";

const { dashboard } = messages;
const session = { "GET /api/session": { json: SESSION } };

function open(path: string, board: Parameters<typeof boardRoutes>[0] = {}, routes = {}) {
  mockFetch({ ...session, ...boardRoutes(board), ...routes });
  return renderApp(path);
}
const region = (name: string) => screen.findByRole("region", { name });

it("points the way on the figures that lead somewhere, and only on those", async () => {
  open("/");
  const stats = within(await region(dashboard.stats.label));
  const tile = (name: string) => stats.getByRole("group", { name });
  await waitFor(() => expect(tile(dashboard.stats.waiting)).toHaveTextContent("↓"));
  expect(tile(dashboard.stats.blocked)).toHaveTextContent("↓");
  expect(tile(dashboard.stats.running)).toHaveTextContent("→");
  expect(tile(dashboard.stats.done).textContent).not.toMatch(/[↓→]/);
});

it("says a date that has passed is overdue, and keeps it whole", async () => {
  open("/", {
    tasks: [task({ id: "t02", title: "Export", due_date: "2000-01-05", priority: "P1" })],
  });
  const card = within(await region(dashboard.urgent.title));
  const due = await card.findByText(dashboard.urgent.overdue("5 Jan"));
  expect(due).toHaveClass("due");
});

it("names the due group as the rest when a task is already listed above", async () => {
  open("/", {
    tasks: [
      task({ id: "a", title: "A", priority: "P0", due_date: "2000-01-05" }),
      task({ id: "b", title: "B", due_date: "2000-01-06" }),
    ],
  });
  const card = within(await region(dashboard.urgent.title));
  expect(await card.findByText(dashboard.urgent.alsoDue)).toBeInTheDocument();
});

const event = (type: string, payload: Record<string, unknown> = {}, entity = "t05") => ({
  seq: 1,
  id: "e",
  at: "2026-12-04T10:00:00Z",
  actor_kind: "orchestrator",
  actor_id: "o1",
  via: null,
  entity_id: entity,
  type: type as "assigned",
  payload,
  reason: null,
  hash: "0".repeat(64),
});

it.each([
  [event("assigned", { agent: "a1" }), "o1 assigned t05 to a1"],
  [event("unassigned", { agent: "a1" }), "o1 unassigned t05 from a1"],
  [event("comment_added", { text: "hi" }), "o1 commented on t05"],
  [event("dependency_added", { blocker: "t06" }), "o1 made t05 wait for t06"],
  [event("dependency_removed", { blocker: "t06" }), "o1 stopped t05 waiting for t06"],
  [event("subtask_added"), "o1 added a subtask to t05"],
  [event("subtask_status_changed"), "o1 moved a subtask of t05"],
  [event("item_created", { status: "backlog", type: "bug" }), "o1 created t05"],
  [event("item_created", { kind: "epic", title: "Owner UI" }, "ui"), "o1 created the epic ui"],
  [event("agent_registered", {}, "a3"), "o1 registered the agent a3"],
])("words what the orchestrator does", (one, text) => {
  expect(activityRows([one], [])[0]?.text).toBe(text);
});

it("shows the title of a new epic under its line", () => {
  const made = event("item_created", { kind: "epic", title: "Owner UI" }, "ui");
  expect(activityRows([made], [])[0]?.detail).toBe("Owner UI");
});

it("says what could not be loaded without bending its name", () => {
  expect(dashboard.couldNotLoad("Needs you")).toBe("Could not load: Needs you.");
});

it("counts the blocked inside an epic", async () => {
  open("/", {
    epics: [{ id: "ui", project_id: "kairos", title: "Owner UI" }],
    tasks: [
      task({ id: "a", title: "a", parent_id: "ui", blocked_by: ["z"] }),
      task({ id: "b", title: "b", parent_id: "ui" }),
    ],
  });
  const card = within(await region(dashboard.epics.title));
  const row = (await card.findByRole("link", { name: "Owner UI" })).closest("li");
  expect(row).toHaveTextContent("Kairos · 2 backlog, 1 of them blocked");
});

it("shows a short id as text in the side cards, and lets a cut one be copied", async () => {
  const long = "0123456789abcdef0123456789abcdef";
  open("/", { tasks: [task({ id: "t06", title: "Short" }), task({ id: long, title: "Long" })] });
  const card = within(await region(dashboard.unstartedCard.title));
  await card.findByRole("link", { name: "Short" });
  expect(card.queryByRole("button", { name: "t06" })).not.toBeInTheDocument();
  expect(card.getByTitle(long).tagName).toBe("BUTTON");
});

it("lists the orchestrator after the agents that carry work", async () => {
  open("/agents");
  const rows = within(await screen.findByRole("table")).getAllByRole("row");
  expect(rows.at(-1)).toHaveTextContent(messages.agentsPage.plans);
});

const failing = { status: 500, text: "boom" };

it("says on the Agents page and in the foot that a refresh failed", async () => {
  const user = userEvent.setup();
  open("/agents");
  await screen.findByRole("table");
  mockFetch({ ...session, ...boardRoutes(), "GET /api/tasks": failing });
  await user.click(screen.getByRole("link", { name: /^Dashboard/ }));
  await region(dashboard.urgent.title);
  await user.click(screen.getByRole("link", { name: messages.tabs.agents }));
  expect(
    await screen.findByText(/^Not refreshed since/, undefined, { timeout: 9000 }),
  ).toBeInTheDocument();
  expect(screen.getByText(/^Last synced/)).toBeInTheDocument();
}, 15000);

it("warns in the foot when only the events could not be refreshed", async () => {
  open("/", {}, { "GET /api/events": failing });
  const card = within(await region(dashboard.activity.title));
  await card.findByRole("alert", undefined, { timeout: 9000 });
  expect(await screen.findByText(/^Last synced|^Not synced/)).toBeInTheDocument();
}, 12000);

it("does not count a task as blocked once its blocker is finished", async () => {
  open("/", {
    epics: [{ id: "ui", project_id: "kairos", title: "Owner UI" }],
    tasks: [
      task({ id: "a", title: "a", parent_id: "ui", blocked_by: ["z"] }),
      task({ id: "z", title: "z", status: "done" }),
    ],
  });
  const card = within(await region(dashboard.epics.title));
  const row = (await card.findByRole("link", { name: "Owner UI" })).closest("li");
  expect(row).toHaveTextContent("Kairos · 1 backlog");
  expect(row).not.toHaveTextContent("blocked");
});
