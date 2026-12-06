import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { messages } from "../../messages";
import { APPROVALS, boardRoutes, EMPTY_BOARD, PROPOSALS, task } from "../../test/board";
import { mockFetch } from "../../test/mockFetch";
import { renderApp, SESSION } from "../../test/renderApp";

const { dashboard } = messages;
const words = dashboard.needs;
const NOW = new Date(2026, 11, 4, 12, 0);
const ago = (minutes: number) => new Date(NOW.getTime() - minutes * 60_000).toISOString();

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(NOW);
});
afterEach(() => vi.useRealTimers());

const [delivery, cancellation] = APPROVALS as [
  (typeof APPROVALS)[number],
  (typeof APPROVALS)[number],
];
const [proposal] = PROPOSALS as [(typeof PROPOSALS)[number]];

const TASKS = [
  task({
    id: "t06",
    title: "Fix the loop",
    status: "in_progress",
    priority: "P0",
    assignee: "a1",
    status_since: ago(17),
    criteria: [{ id: "c1", text: "No second redirect", evidence: [] }],
  }),
  task({
    id: "t08",
    title: "Rate limit",
    status: "in_review",
    criteria: [
      {
        id: "c1",
        text: "Sixth is refused",
        evidence: [
          { kind: "command_output", content: "214 passed", added_by: "a1" },
          { kind: "link", content: "javascript:alert(1)", added_by: "a1" },
        ],
      },
    ],
  }),
  task({ id: "t11", title: "Document", blocked_by: ["t06"] }),
  task({ id: "t12", title: "Test", blocked_by: ["t06"] }),
];

const BOARD = {
  tasks: TASKS,
  approvals: [
    { ...delivery, requested_at: ago(18), reason: "Five <b>a</b> minute." },
    { ...cancellation, requested_at: ago(12) },
  ],
  proposals: [{ ...proposal, requested_at: ago(11) }],
};

function open(board: Parameters<typeof boardRoutes>[0] = BOARD, routes = {}) {
  mockFetch({ "GET /api/session": { json: SESSION }, ...boardRoutes(board), ...routes });
  return renderApp("/");
}
const needs = async () => within(await screen.findByRole("region", { name: dashboard.needsYou }));
const items = (region: ReturnType<typeof within>) => region.queryAllByRole("article");

it("shows the cancellation first, with what it holds up and how long the task has run", async () => {
  open();
  const region = await needs();
  await region.findByRole("link", { name: "Fix the loop" });
  const [first] = items(region);
  expect(first).toHaveAttribute("id", "req-t06");
  expect(first).toHaveTextContent(words.kinds.cancellation);
  expect(first).toHaveTextContent("P0");
  expect(first).toHaveTextContent("“Already fixed upstream.”");
  expect(first).toHaveTextContent("Holds up t11 and t12. A cancelled task no longer blocks them.");
  expect(first).toHaveTextContent(
    "a1 · 12 min ago · in progress for 17 min · 0 of 1 criteria met · Kairos",
  );
});

it("shows a delivery with one piece of evidence, and agent text as text", async () => {
  open();
  const region = await needs();
  const item = (await region.findByRole("link", { name: "Rate limit" })).closest(
    "article",
  ) as HTMLElement;
  expect(item).toHaveTextContent("“Five <b>a</b> minute.”");
  expect(item.querySelector("b")).toBeNull();
  expect(item).toHaveTextContent("214 passed");
  expect(item).toHaveTextContent("Sixth is refused · command output from a1");
  expect(item).not.toHaveTextContent("javascript:");
  expect(item).toHaveTextContent("a1 · 18 min ago · 1 of 1 criteria met · Kairos");
});

it("never makes a link of evidence", async () => {
  const [, rate] = TASKS;
  const only = {
    ...rate,
    criteria: [
      {
        id: "c1",
        text: "x",
        evidence: [{ kind: "link", content: "javascript:alert(1)", added_by: "a1" }],
      },
    ],
  };
  open({ tasks: [only as (typeof TASKS)[number]], approvals: [delivery], proposals: [] });
  const region = await needs();
  expect(await region.findByText("javascript:alert(1)")).toBeInTheDocument();
  expect(region.getAllByRole("link").map((link) => link.getAttribute("href"))).toEqual([
    "/kanban/kairos/tasks/t08",
  ]);
});

it("shows a project with its files and area, and a status change in its own words", async () => {
  open({
    tasks: [],
    approvals: [],
    proposals: [
      { ...proposal, requested_at: ago(11) },
      {
        ...proposal,
        id: 2,
        project_id: "lab",
        kind: "change_status",
        title: null,
        area: null,
        target_status: "active",
        files: [],
      },
    ],
  });
  const region = await needs();
  const opening = (await region.findByText(words.openProject("Sandbox"))).closest(
    "article",
  ) as HTMLElement;
  expect(opening).toHaveTextContent("docs/superpowers/specs/sandbox.md");
  expect(opening).toHaveTextContent("o1 · 11 min ago · 1 file · Research");
  const change = region
    .getByText(words.changeProject("Lab", "active"))
    .closest("article") as HTMLElement;
  // No time recorded: no age.
  expect(change).toHaveTextContent(/o1 · 0 files/);
});

it("shows the id when the task is not in the list", async () => {
  open({ tasks: [], approvals: [delivery], proposals: [] });
  const region = await needs();
  expect(await region.findByText("t08")).toBeInTheDocument();
  expect(items(region)).toHaveLength(1);
});

it("filters by kind, and says when a filter finds nothing", async () => {
  const user = userEvent.setup();
  open({ ...BOARD, proposals: [] });
  const region = await needs();
  await region.findByRole("link", { name: "Fix the loop" });
  await user.click(region.getByRole("button", { name: words.filters.delivery }));
  expect(items(region)).toHaveLength(1);
  expect(region.getByRole("button", { name: words.filters.delivery })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await user.click(region.getByRole("button", { name: words.filters.project }));
  expect(region.getByText(words.noneOf.project)).toBeInTheDocument();
  await user.click(region.getByRole("button", { name: words.filters.all }));
  expect(items(region)).toHaveLength(2);
});

it("says the agents are working when nothing waits", async () => {
  mockFetch({ "GET /api/session": { json: SESSION }, ...EMPTY_BOARD });
  renderApp("/");
  const region = await needs();
  expect(await region.findByText(words.none)).toBeInTheDocument();
});

const many = Array.from({ length: 7 }, (_, n) =>
  task({ id: `m${n}`, title: `Task ${n}`, priority: "P0", status: "in_review" }),
);
const asked = many.map((one, n) => ({ ...delivery, task_id: one.id, requested_at: ago(100 - n) }));

it("shows five and the rest behind a button", async () => {
  const user = userEvent.setup();
  open({ tasks: many, approvals: asked, proposals: [] });
  const region = await needs();
  await region.findByRole("link", { name: "Task 0" });
  expect(items(region)).toHaveLength(5);
  await user.click(region.getByRole("button", { name: dashboard.more(2) }));
  expect(items(region)).toHaveLength(7);
});

it("goes from a side card to the request, past the filter and the limit, twice", async () => {
  const user = userEvent.setup();
  open({ tasks: many, approvals: asked, proposals: [] });
  const region = await needs();
  await region.findByRole("link", { name: "Task 0" });
  await user.click(region.getByRole("button", { name: words.filters.cancellation }));
  const urgent = within(screen.getByRole("region", { name: dashboard.urgent.title }));
  const row = (await urgent.findByRole("link", { name: "Task 0" })).closest("li") as HTMLElement;
  const jump = within(row).getByRole("link", { name: words.jump });
  expect(jump).toHaveAttribute("href", "#req-m0");
  await user.click(jump);
  await waitFor(() => expect(document.getElementById("req-m0")).toHaveFocus());
  expect(region.getByRole("button", { name: words.filters.all })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  jump.focus();
  await user.click(jump);
  await waitFor(() => expect(document.getElementById("req-m0")).toHaveFocus());
});

it("reaches a sixth request, and offers the jump on a blocker too", async () => {
  const user = userEvent.setup();
  const tasks = [...many, task({ id: "w", title: "waits", blocked_by: ["m6"] })];
  // m6 holds one up, so it comes first; m5 is the one past the limit.
  open({ tasks, approvals: asked, proposals: [] });
  const region = await needs();
  await region.findByRole("link", { name: "Task 0" });
  expect(document.getElementById("req-m5")).toBeNull();
  const blocked = within(screen.getByRole("region", { name: dashboard.blockedCard.title }));
  await user.click(await blocked.findByRole("link", { name: words.jump }));
  await waitFor(() => expect(document.getElementById("req-m6")).toHaveFocus());
});

it("offers no jump where nothing is asked", async () => {
  open({ tasks: TASKS, approvals: [], proposals: [] });
  const urgent = within(await screen.findByRole("region", { name: dashboard.urgent.title }));
  await urgent.findByRole("link", { name: "Fix the loop" });
  expect(urgent.queryByRole("link", { name: words.jump })).not.toBeInTheDocument();
});

const failing = { status: 500, text: "boom" };

it("says the data could not be loaded instead of showing an empty queue", async () => {
  open(BOARD, { "GET /api/approvals": failing, "GET /api/proposals": failing });
  const region = await needs();
  expect(await region.findByRole("alert", undefined, { timeout: 9000 })).toHaveTextContent(
    dashboard.couldNotLoad(dashboard.needsYou),
  );
  expect(region.queryByText(words.none)).not.toBeInTheDocument();
}, 12000);

it("still lists the requests when the proposals cannot be loaded", async () => {
  open(BOARD, { "GET /api/proposals": failing });
  const region = await needs();
  expect(await region.findByRole("link", { name: "Rate limit" })).toBeInTheDocument();
  expect(await region.findByRole("alert", undefined, { timeout: 9000 })).toBeInTheDocument();
  expect(region.queryByText(words.none)).not.toBeInTheDocument();
}, 12000);
