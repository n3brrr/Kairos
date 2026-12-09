/** What the design audit of the decisions pinned. */
import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { POLL_MS } from "../../api/queries";
import { messages } from "../../messages";
import { APPROVALS, boardRoutes, PROPOSALS, task } from "../../test/board";
import { mockFetch, type Reply } from "../../test/mockFetch";
import { renderApp, SESSION } from "../../test/renderApp";

const { dashboard } = messages;
const words = dashboard.needs;
const verbs = words.act;
const ideas = dashboard.proposed;
const [delivery, cancellation] = APPROVALS as [
  (typeof APPROVALS)[number],
  (typeof APPROVALS)[number],
];
const [proposal] = PROPOSALS as [(typeof PROPOSALS)[number]];

const rate = task({ id: "t08", title: "Rate limit", status: "in_review", priority: "P1" });
const loop = task({ id: "t06", title: "Fix the loop", status: "in_progress", priority: "P2" });
const TASKS = [rate, loop];
const BOARD = { tasks: TASKS, approvals: [delivery, cancellation], proposals: [] };

function open(
  routes: Parameters<typeof mockFetch>[0] = {},
  board: Parameters<typeof boardRoutes>[0] = BOARD,
) {
  const fetched = mockFetch({
    "GET /api/session": { json: SESSION },
    ...boardRoutes(board),
    ...routes,
  });
  renderApp("/");
  return fetched;
}
const needs = async () => within(await screen.findByRole("region", { name: dashboard.needsYou }));
async function article(text: string) {
  const found = await (await needs()).findByText(text);
  return found.closest("article") as HTMLElement;
}
const order = (region: ReturnType<typeof within>) =>
  region
    .getAllByRole("article")
    .map((one: HTMLElement) => one.querySelector(".req-title")?.textContent);
const failing = { status: 500, text: "boom" };
const refused: Reply = {
  status: 409,
  json: { code: "request_not_pending", message: "Not pending.", gates: [] },
};

it("does not let a task be approved while the tasks cannot be read", async () => {
  open({ "GET /api/tasks": failing });
  const item = await article("t06");
  expect(
    await within(item).findByText(words.unread, undefined, { timeout: 9000 }),
  ).toBeInTheDocument();
  expect(within(item).getByRole("button", { name: verbs.approveCancel })).toHaveAttribute(
    "aria-disabled",
    "true",
  );
  await userEvent.click(within(item).getByRole("button", { name: verbs.approveCancel }));
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(within(item).getByRole("button", { name: dashboard.retry })).toBeInTheDocument();
  await userEvent.click(within(item).getByRole("button", { name: words.details.show }));
  expect(within(item).queryByText(words.details.none)).not.toBeInTheDocument();
}, 12000);

it("does not say a filter is empty when its list could not be read", async () => {
  const user = userEvent.setup();
  open({ "GET /api/proposals": failing });
  const region = await needs();
  await region.findByRole("alert", undefined, { timeout: 9000 });
  await user.click(region.getByRole("button", { name: words.filters.project }));
  expect(region.queryByText(words.noneOf.project)).not.toBeInTheDocument();
}, 12000);

it("moves the focus to the next request after a decision, and says what happened", async () => {
  const user = userEvent.setup();
  let done = false;
  open({
    "GET /api/approvals": () => ({ json: done ? [cancellation] : [delivery, cancellation] }),
    "POST /api/approvals/t08/resolve": () => {
      done = true;
      return { json: {} };
    },
  });
  const item = await article("Rate limit");
  await user.click(within(item).getByRole("button", { name: verbs.approve }));
  await waitFor(() => expect(document.getElementById("req-t06")).toHaveFocus());
  // Beside the card, not in it: it is there before and after the list.
  expect(screen.getByText(verbs.approved("t08")).closest("[role=status]")).not.toBeNull();
});

it("keeps the note of a rejection the server refused", async () => {
  const user = userEvent.setup();
  open({ "POST /api/approvals/t06/resolve": refused });
  const item = await article("Fix the loop");
  await user.click(within(item).getByRole("button", { name: verbs.reject }));
  await user.type(within(screen.getByRole("dialog")).getByRole("textbox"), "Still looping.");
  await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: verbs.reject }));
  await within(item).findByRole("alert");
  await waitFor(() =>
    expect(within(item).getByRole("button", { name: verbs.reject })).not.toHaveAttribute(
      "aria-disabled",
      "true",
    ),
  );
  await user.click(within(item).getByRole("button", { name: verbs.reject }));
  expect(within(screen.getByRole("dialog")).getByRole("textbox")).toHaveValue("Still looping.");
});

it("does not shift the requests under the pointer when a poll brings a higher one", async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  try {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    open();
    const region = await needs();
    await region.findByRole("link", { name: "Rate limit" });
    const before = order(region);
    await user.hover(region.getByRole("link", { name: "Rate limit" }));
    const urgent = task({ id: "t99", title: "Urgent one", status: "in_review", priority: "P0" });
    mockFetch({
      "GET /api/session": { json: SESSION },
      ...boardRoutes({
        ...BOARD,
        tasks: [...TASKS, urgent],
        approvals: [{ ...delivery, task_id: "t99" }, delivery, cancellation],
      }),
    });
    await act(() => vi.advanceTimersByTimeAsync(POLL_MS));
    await region.findByRole("link", { name: "Urgent one" });
    expect(order(region)).toEqual([...before, "Urgent one"]);
    await user.unhover(region.getByRole("link", { name: "Rate limit" }));
    await waitFor(() => expect(order(region)[0]).toBe("Urgent one"));
  } finally {
    vi.useRealTimers();
  }
});

it("leaves a refused request where it was once it is gone", async () => {
  const user = userEvent.setup();
  let answered = false;
  open({
    "GET /api/approvals": () => ({ json: answered ? [delivery] : [delivery, cancellation] }),
    "POST /api/approvals/t06/resolve": () => {
      answered = true;
      return refused;
    },
  });
  const region = await needs();
  await region.findByRole("link", { name: "Fix the loop" });
  const before = order(region);
  expect(before[1]).toBe("Fix the loop");
  const item = await article("Fix the loop");
  await user.click(within(item).getByRole("button", { name: verbs.reject }));
  await user.type(within(screen.getByRole("dialog")).getByRole("textbox"), "No.");
  await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: verbs.reject }));
  await region.findByRole("button", { name: verbs.dismiss });
  expect(order(region)).toEqual(before);
});

it("shows the other proposed tasks on request", async () => {
  const user = userEvent.setup();
  const many = Array.from({ length: 5 }, (_, n) =>
    task({ id: `p${n}`, title: `Idea ${n}`, status: "proposed" }),
  );
  open({}, { tasks: many, approvals: [], proposals: [] });
  const card = within(await screen.findByRole("region", { name: ideas.title }));
  await user.click(await card.findByRole("button", { name: dashboard.more(2) }));
  expect(card.getAllByRole("article")).toHaveLength(5);
});

it("names each request and ties its buttons to that name", async () => {
  open({}, { ...BOARD, proposals: [proposal] });
  const item = await article("Rate limit");
  expect(item).toHaveAccessibleName(/t08.*Rate limit/);
  expect(within(item).getByRole("button", { name: verbs.approve })).toHaveAccessibleDescription(
    /Rate limit/,
  );
});

it("ages a request while nothing else changes", async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  try {
    const asked = new Date(Date.now() - 2 * 60_000).toISOString();
    open({}, { ...BOARD, approvals: [{ ...delivery, requested_at: asked }] });
    const item = await article("Rate limit");
    expect(item).toHaveTextContent("2 min ago");
    await act(() => vi.advanceTimersByTimeAsync(10 * 60_000));
    expect(item).toHaveTextContent("12 min ago");
  } finally {
    vi.useRealTimers();
  }
});
