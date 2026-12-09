import { act, fireEvent, screen, within } from "@testing-library/react";
import type { components } from "../../api/schema";
import { messages } from "../../messages";
import {
  AGENTS,
  APPROVALS,
  boardRoutes,
  EMPTY_BOARD,
  PROPOSALS,
  TASKS,
  task,
} from "../../test/board";
import { mockFetch } from "../../test/mockFetch";
import { renderApp, SESSION } from "../../test/renderApp";

const { dashboard, statuses } = messages;
const NOW = new Date(2026, 11, 4, 12, 0);
const ago = (minutes: number) => new Date(NOW.getTime() - minutes * 60_000).toISOString();

const resolved = (approved: boolean, kind: string, seq: number) =>
  ({
    seq,
    id: `e${seq}`,
    at: ago(5),
    actor_kind: "owner",
    actor_id: "owner",
    via: null,
    entity_id: "t09",
    type: "approval_resolved",
    payload: { approved, kind },
    reason: null,
    hash: "0".repeat(64),
  }) satisfies components["schemas"]["EventResponse"];

const asked = APPROVALS.map((request, at) => ({ ...request, requested_at: ago(18 - at * 6) }));
const proposed = PROPOSALS.map((proposal) => ({ ...proposal, requested_at: ago(11) }));

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(NOW);
});
afterEach(() => vi.useRealTimers());

function open(routes: Parameters<typeof mockFetch>[0] = {}) {
  const fetched = mockFetch({
    "GET /api/session": { json: SESSION },
    ...boardRoutes({
      approvals: asked,
      proposals: proposed,
      events: [
        resolved(true, "delivery", 3),
        resolved(false, "delivery", 2),
        resolved(true, "cancellation", 1),
      ],
    }),
    ...routes,
  });
  return { ...renderApp("/"), fetched };
}
const stats = () => screen.findByRole("region", { name: dashboard.stats.label });
const stat = async (name: string) => within(await stats()).getByRole("group", { name });
const region = (name: string) => screen.findByRole("region", { name });

it("heads the page with its actions and no line under the title", async () => {
  open();
  const title = await screen.findByRole("heading", { level: 1, name: messages.tabs.dashboard });
  expect(title.parentElement?.querySelector("p")).toBeNull();
  expect(screen.getByRole("link", { name: dashboard.openBoard })).toHaveAttribute(
    "href",
    "/kanban",
  );
  fireEvent.click(screen.getByRole("button", { name: messages.kanban.newTask }));
  expect(screen.getByRole("dialog", { name: messages.kanban.newTask })).toBeInTheDocument();
});

it("counts what waits, what is blocked, what runs and what is done", async () => {
  open();
  await within(await stats()).findByText(dashboard.stats.approvedToday("1"));
  const waiting = await stat(dashboard.stats.waiting);
  expect(within(waiting).getByRole("img", { name: "3" })).toBeInTheDocument();
  expect(waiting).toHaveTextContent("1 delivery · 1 cancellation · 1 project · oldest 18 min ago");
  expect(within(waiting).getByRole("link")).toHaveAttribute("href", "#needs");
  const blocked = await stat(dashboard.stats.blocked);
  expect(blocked).toHaveTextContent("t06 holds up 1");
  expect(within(blocked).getByRole("link")).toHaveAttribute("href", "#blocked");
  const running = await stat(dashboard.stats.running);
  expect(running).toHaveTextContent(dashboard.stats.slots(1, 3));
  expect(within(running).getByRole("link")).toHaveAttribute("href", "/agents");
  const done = await stat(dashboard.stats.done);
  expect(within(done).getByRole("img", { name: "1" })).toBeInTheDocument();
  expect(within(done).queryByRole("link")).not.toBeInTheDocument();
});

it("asks for today's resolutions since local midnight", async () => {
  const { fetched } = open();
  await within(await stats()).findByText(dashboard.stats.approvedToday("1"));
  const call = fetched.calls.find((request) => request.url.includes("approval_resolved"));
  const query = new URL(call?.url ?? "http://x").searchParams;
  expect(query.get("since")).toBe(new Date(2026, 11, 4).toISOString());
  expect(query.get("limit")).toBe("200");
});

it("says 200+ when the events fill the read", async () => {
  open({
    "GET /api/events": {
      json: Array.from({ length: 200 }, (_, n) => resolved(true, "delivery", n)),
    },
  });
  expect(
    await within(await stats()).findByText(dashboard.stats.approvedToday("200+")),
  ).toBeInTheDocument();
});

it("says zero plainly on an empty board", async () => {
  open(EMPTY_BOARD);
  const blocked = await stat(dashboard.stats.blocked);
  expect(await within(blocked).findByText(dashboard.stats.nothingBlocked)).toBeInTheDocument();
  expect(await stat(dashboard.stats.running)).toHaveTextContent(dashboard.stats.slots(0, 0));
  const waiting = await stat(dashboard.stats.waiting);
  expect(within(waiting).getByRole("img", { name: "0" })).toBeInTheDocument();
  expect(waiting).not.toHaveTextContent("oldest");
  const bar = await region(dashboard.tasksByStatus);
  expect(within(bar).getByText(dashboard.noTasks)).toBeInTheDocument();
  expect(bar.innerHTML).not.toContain("NaN");
});

it("leaves out only the note when the events cannot be read", async () => {
  open({ "GET /api/events": { status: 500, text: "boom" } });
  const done = await stat(dashboard.stats.done);
  expect(await within(done).findByRole("img", { name: "1" })).toBeInTheDocument();
  expect(done).not.toHaveTextContent("approved today");
});

it("counts as blocked only a task whose blocker is still open", async () => {
  const tasks = [
    task({ id: "open", title: "Open blocker", status: "in_progress" }),
    task({ id: "finished", title: "Done blocker", status: "done" }),
    task({ id: "w1", title: "Waits on an open task", blocked_by: ["open"] }),
    task({ id: "w2", title: "Waits on a done task", blocked_by: ["finished"] }),
    task({ id: "w4", title: "Waits on an unknown task", blocked_by: ["ghost"] }),
  ];
  open({ ...boardRoutes({ tasks }) });
  const blocked = await stat(dashboard.stats.blocked);
  expect(await within(blocked).findByRole("img", { name: "2" })).toBeInTheDocument();
});

it("draws the tasks by status with their total and the active projects", async () => {
  open();
  const bar = await region(dashboard.tasksByStatus);
  expect(
    await within(bar).findByText(dashboard.statusSummary(TASKS.length, 1)),
  ).toBeInTheDocument();
  expect(within(bar).getByText(statuses.backlog).closest("li")).toHaveTextContent(
    `${statuses.backlog}3`,
  );
});

it("holds a block with a placeholder, then offers Retry, which asks again", async () => {
  let answer: (reply: { status: number; text: string }) => void = () => {};
  const held = new Promise<{ status: number; text: string }>((resolve) => {
    answer = resolve;
  });
  const { fetched } = open({ "GET /api/tasks": () => held });
  const bar = await region(dashboard.tasksByStatus);
  expect(bar.querySelector("[aria-busy='true']")).not.toBeNull();
  await act(async () => answer({ status: 500, text: "boom" }));
  expect(await within(bar).findByRole("alert", undefined, { timeout: 8000 })).toHaveTextContent(
    dashboard.couldNotLoad(dashboard.tasksByStatus),
  );
  const asks = () => fetched.calls.filter((r) => r.url.endsWith("/api/tasks")).length;
  const before = asks();
  fireEvent.click(within(bar).getByRole("button", { name: dashboard.retry }));
  await vi.waitFor(() => expect(asks()).toBeGreaterThan(before));
}, 12000);

it("keeps old data when a refresh fails, and says since when it is stale", async () => {
  open();
  const bar = await region(dashboard.tasksByStatus);
  await within(bar).findByText(dashboard.statusSummary(TASKS.length, 1));
  expect(screen.queryByText(dashboard.staleSince("12:00"))).not.toBeInTheDocument();
  mockFetch({
    "GET /api/session": { json: SESSION },
    ...boardRoutes({ agents: AGENTS }),
    "GET /api/tasks": { status: 500, text: "boom" },
  });
  await act(() => vi.advanceTimersByTimeAsync(20_000));
  expect(await screen.findByText(dashboard.staleSince("12:00"))).toBeInTheDocument();
  expect(within(bar).getByText(dashboard.statusSummary(TASKS.length, 1))).toBeInTheDocument();
}, 12000);
