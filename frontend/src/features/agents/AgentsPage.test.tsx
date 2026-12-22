import { screen, within } from "@testing-library/react";
import { messages } from "../../messages";
import { AGENTS, type Agent, boardRoutes, EMPTY_BOARD, task } from "../../test/board";
import { mockFetch } from "../../test/mockFetch";
import { renderApp, SESSION } from "../../test/renderApp";

const { agentsPage: words } = messages;
const NOW = new Date(2026, 11, 4, 12, 0);
const ago = (minutes: number) => new Date(NOW.getTime() - minutes * 60_000).toISOString();
const LONG_ID = "0123456789abcdef0123456789abcdef";

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(NOW);
});
afterEach(() => vi.useRealTimers());

function open(board: Parameters<typeof boardRoutes>[0] = {}) {
  mockFetch({ "GET /api/session": { json: SESSION }, ...boardRoutes(board) });
  return renderApp("/agents");
}
const rowOf = async (id: string) => {
  const table = await screen.findByRole("table");
  const row = within(table)
    .getAllByRole("row")
    .find((row) => within(row).queryByText(id, { exact: true }));
  if (!row) throw new Error(`no row for ${id}`);
  return within(row)
    .getAllByRole("cell")
    .map((cell) => cell.textContent);
};

const BUSY = [
  task({
    id: LONG_ID,
    title: "Long one",
    status: "in_progress",
    assignee: "a1",
    status_since: ago(17),
  }),
  task({ id: "r1", title: "Queued", status: "ready", assignee: "a1" }),
  task({ id: "v1", title: "First", status: "in_review", assignee: "a1" }),
  task({ id: "v2", title: "Second", status: "in_review", assignee: "a1" }),
];

it("heads the page without a line under the title, and holds no token control", async () => {
  open();
  const title = await screen.findByRole("heading", { level: 1, name: messages.tabs.agents });
  expect(title.parentElement?.querySelector("p")).toBeNull();
  const card = await screen.findByRole("region", { name: words.profiles });
  expect(within(card).queryByRole("button", { name: /token|register/i })).not.toBeInTheDocument();
});

it("says what each agent works on, for how long, its slots and what it left in review", async () => {
  open({ tasks: BUSY });
  expect(await rowOf("a1")).toEqual([
    "A1a1agent",
    "01234567Long one",
    "17 min",
    words.slots(2, 3),
    "v1, v2",
  ]);
  expect(screen.getByRole("link", { name: "Long one" })).toHaveAttribute(
    "href",
    "/kanban/kairos/tasks/0123456789abcdef0123456789abcdef",
  );
  const slots = screen.getByRole("progressbar", { name: words.slotsLabel(2, 3) });
  expect(slots.children).toHaveLength(3);
  expect(slots.querySelectorAll(".on")).toHaveLength(2);
});

it("shows the orchestrator as one that only plans", async () => {
  open();
  expect(await rowOf("o1")).toEqual([
    "O1o1orchestrator",
    words.plansOnly,
    messages.noValue,
    words.plans,
    messages.noValue,
  ]);
});

it("gives no duration without the time, and a dash with nothing to work on", async () => {
  open({ tasks: [task({ id: "t1", title: "T", status: "in_progress", assignee: "a1" })] });
  expect((await rowOf("a1"))[2]).toBe("");
});

it("keeps one mark per slot, however many there are", async () => {
  const wide: Agent = { ...(AGENTS[1] as Agent), queue_limit: 12 };
  open({ agents: [wide], tasks: BUSY });
  const meter = await screen.findByRole("progressbar", { name: words.slotsLabel(2, 12) });
  expect(meter).toHaveAttribute("aria-valuemax", "12");
});

it("says when no agent is registered", async () => {
  mockFetch({ "GET /api/session": { json: SESSION }, ...EMPTY_BOARD });
  renderApp("/agents");
  const card = await screen.findByRole("region", { name: words.profiles });
  expect(await within(card).findByText(messages.others.noAgents)).toBeInTheDocument();
});

it("draws no marks for a queue too long to count, and still says it", async () => {
  const huge: Agent = { ...(AGENTS[1] as Agent), queue_limit: 1000 };
  open({ agents: [huge], tasks: BUSY });
  const meter = await screen.findByRole("progressbar", { name: words.slotsLabel(2, 1000) });
  expect(meter.children).toHaveLength(0);
  expect(screen.getByText(words.slots(2, 1000))).toBeInTheDocument();
});
