/** Ages and "today" move on their own: a poll that brings the same data redraws nothing. */
import { act, screen, within } from "@testing-library/react";
import { messages } from "../../messages";
import { APPROVALS, boardRoutes, task } from "../../test/board";
import { mockFetch } from "../../test/mockFetch";
import { renderApp, SESSION } from "../../test/renderApp";

const { dashboard } = messages;
const [delivery] = APPROVALS as [(typeof APPROVALS)[number]];
const NOW = new Date(2026, 11, 4, 23, 40);
const ago = (minutes: number) => new Date(NOW.getTime() - minutes * 60_000).toISOString();
const MINUTE = 60_000;

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(NOW);
});
afterEach(() => vi.useRealTimers());

const BOARD = {
  tasks: [
    task({ id: "t06", title: "Loop", status: "in_progress", assignee: "a1", status_since: ago(2) }),
    task({ id: "t07", title: "Tidy", priority: "P1", due_date: "2026-12-04" }),
  ],
  approvals: [{ ...delivery, requested_at: ago(2) }],
  proposals: [],
};

function open(path: string) {
  const fetched = mockFetch({ "GET /api/session": { json: SESSION }, ...boardRoutes(BOARD) });
  renderApp(path);
  return fetched;
}
const later = (minutes: number) => act(() => vi.advanceTimersByTimeAsync(minutes * MINUTE));

it("ages the oldest request while nothing else changes", async () => {
  open("/");
  const tile = await screen.findByRole("group", { name: dashboard.stats.waiting });
  expect(await within(tile).findByText(/oldest 2 min ago/)).toBeInTheDocument();
  await later(10);
  expect(within(tile).getByText(/oldest 12 min ago/)).toBeInTheDocument();
});

it("lengthens how long an agent has been at a task", async () => {
  open("/agents");
  const table = await screen.findByRole("table");
  expect(await within(table).findByText("2 min")).toBeInTheDocument();
  await later(10);
  expect(within(table).getByText("12 min")).toBeInTheDocument();
});

it("starts a new day at midnight: what was approved today, and what is overdue", async () => {
  const fetched = open("/");
  const urgent = await screen.findByRole("region", { name: dashboard.urgent.title });
  expect(await within(urgent).findByText(dashboard.urgent.due("4 Dec"))).toBeInTheDocument();
  await later(30);
  expect(within(urgent).getByText(dashboard.urgent.overdue("4 Dec"))).toBeInTheDocument();
  const midnight = new Date(2026, 11, 5).toISOString();
  const asked = fetched.calls.map((call) => new URL(call.url).searchParams.get("since"));
  expect(asked).toContain(midnight);
});
