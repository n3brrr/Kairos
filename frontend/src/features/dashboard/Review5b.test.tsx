/** What the code review of the decisions pinned: no click decides what the reader did not look at. */
import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { POLL_MS } from "../../api/queries";
import { messages } from "../../messages";
import { APPROVALS, boardRoutes, task } from "../../test/board";
import { mockFetch } from "../../test/mockFetch";
import { renderApp, SESSION } from "../../test/renderApp";
import { SETTLE_MS } from "./useSettle";

const { dashboard } = messages;
const words = dashboard.needs;
const verbs = words.act;
const ideas = dashboard.proposed;
const [delivery, cancellation] = APPROVALS as [
  (typeof APPROVALS)[number],
  (typeof APPROVALS)[number],
];
const session = { "GET /api/session": { json: SESSION } };
const settle = () => act(() => new Promise<void>((done) => setTimeout(done, SETTLE_MS + 50)));

const idea = (n: number) => task({ id: `p${n}`, title: `Idea ${n}`, status: "proposed" });
const posts = (calls: Request[]) =>
  calls.filter((call) => call.method === "POST").map((c) => new URL(c.url).pathname);

async function card(name: string) {
  return within(await screen.findByRole("region", { name }));
}
async function row(region: Awaited<ReturnType<typeof card>>, title: string) {
  return within(
    (await region.findByRole("link", { name: title })).closest("article") as HTMLElement,
  );
}

function openIdeas() {
  const left = new Set([1, 2, 3]);
  const take = (n: number) => () => {
    left.delete(n);
    return { json: idea(n) };
  };
  const fetched = mockFetch({
    ...session,
    ...boardRoutes({ approvals: [], proposals: [] }),
    "GET /api/tasks": () => ({ json: [...left].map(idea) }),
    "POST /api/tasks/p1/move": take(1),
    "POST /api/tasks/p2/move": take(2),
  });
  renderApp("/");
  return fetched;
}

it("ignores a second click that lands on the item sliding into place", async () => {
  const user = userEvent.setup();
  const fetched = openIdeas();
  const region = await card(ideas.title);
  await user.click((await row(region, "Idea 1")).getByRole("button", { name: ideas.accept }));
  await waitFor(() => expect(region.queryByRole("link", { name: "Idea 1" })).toBeNull());
  const next = (await row(region, "Idea 2")).getByRole("button", { name: ideas.accept });
  await user.click(next);
  expect(posts(fetched.calls)).toEqual(["/api/tasks/p1/move"]);
  await settle();
  await user.click(next);
  await waitFor(() => expect(posts(fetched.calls)).toHaveLength(2));
});

it("ignores a second click that falls through a dialog just confirmed", async () => {
  const user = userEvent.setup();
  let release = () => {};
  const fetched = mockFetch({
    ...session,
    ...boardRoutes({ tasks: [idea(1), idea(2)], approvals: [], proposals: [] }),
    "POST /api/tasks/p1/move": new Promise((done) => {
      release = () => done({ json: idea(1) });
    }),
  });
  renderApp("/");
  const region = await card(ideas.title);
  await user.click((await row(region, "Idea 1")).getByRole("button", { name: ideas.discard }));
  const dialog = within(screen.getByRole("dialog"));
  await user.type(dialog.getByRole("textbox"), "No.");
  await user.click(dialog.getByRole("button", { name: ideas.discard }));
  await user.click((await row(region, "Idea 2")).getByRole("button", { name: ideas.accept }));
  expect(posts(fetched.calls)).toEqual(["/api/tasks/p1/move"]);
  release();
});

const rate = task({ id: "t08", title: "Rate limit", status: "in_review", priority: "P2" });
const loop = task({ id: "t06", title: "Fix the loop", status: "in_progress", priority: "P3" });
const urgent = task({ id: "t99", title: "Urgent one", status: "in_review", priority: "P0" });
const titles = (region: Awaited<ReturnType<typeof card>>) =>
  region
    .queryAllByRole("article")
    .map((one: HTMLElement) => one.querySelector(".req-title")?.textContent);

it("orders again once a decision has moved the focus into the list", async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  try {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    let asked = [delivery, cancellation];
    mockFetch({
      ...session,
      ...boardRoutes({ tasks: [rate, loop, urgent], proposals: [] }),
      "GET /api/approvals": () => ({ json: asked }),
      "POST /api/approvals/t08/resolve": () => {
        asked = [cancellation];
        return { json: {} };
      },
    });
    renderApp("/");
    const region = await card(dashboard.needsYou);
    await user.click(
      (await row(region, "Rate limit")).getByRole("button", { name: verbs.approve }),
    );
    await waitFor(() => expect(document.getElementById("req-t06")).toHaveFocus());
    // The pointer was on a button that is gone: onto what is there now, then away.
    await user.hover(document.getElementById("req-t06") as HTMLElement);
    await user.unhover(document.getElementById("req-t06") as HTMLElement);
    asked = [cancellation, { ...delivery, task_id: "t99" }];
    await act(() => vi.advanceTimersByTimeAsync(POLL_MS));
    await region.findByRole("link", { name: "Urgent one" });
    expect(titles(region)).toEqual(["Urgent one", "Fix the loop"]);
  } finally {
    vi.useRealTimers();
  }
});

it("lets go of the order when the list under the pointer empties", async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  try {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    let asked = [delivery];
    mockFetch({
      ...session,
      ...boardRoutes({ tasks: [rate, loop, urgent], proposals: [] }),
      "GET /api/approvals": () => ({ json: asked }),
      "POST /api/approvals/t08/resolve": () => {
        asked = [];
        return { json: {} };
      },
    });
    renderApp("/");
    const region = await card(dashboard.needsYou);
    await user.click(
      (await row(region, "Rate limit")).getByRole("button", { name: verbs.approve }),
    );
    await region.findByText(words.none);
    asked = [cancellation];
    await act(() => vi.advanceTimersByTimeAsync(POLL_MS));
    await region.findByRole("link", { name: "Fix the loop" });
    asked = [{ ...delivery, task_id: "t99" }, cancellation];
    await act(() => vi.advanceTimersByTimeAsync(POLL_MS));
    await region.findByRole("link", { name: "Urgent one" });
    expect(titles(region)).toEqual(["Urgent one", "Fix the loop"]);
  } finally {
    vi.useRealTimers();
  }
});

it("sends nothing from a dialog whose request has changed, and says so", async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  try {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    let asked = [cancellation];
    const board = {
      ...boardRoutes({ tasks: [loop], proposals: [] }),
      "GET /api/approvals": () => ({ json: asked }),
    };
    const fetched = mockFetch({ ...session, ...board });
    renderApp("/");
    const region = await card(dashboard.needsYou);
    await user.click(
      (await row(region, "Fix the loop")).getByRole("button", { name: verbs.approveCancel }),
    );
    // Meanwhile the cancellation is gone and a delivery of the same task waits instead.
    asked = [{ ...delivery, task_id: "t06" }];
    await act(() => vi.advanceTimersByTimeAsync(POLL_MS));
    await region.findByText(words.kinds.delivery, { selector: ".chip" });
    await user.click(
      within(screen.getByRole("dialog")).getByRole("button", { name: verbs.approveCancel }),
    );
    expect(await region.findByRole("alert")).toHaveTextContent(verbs.notApproved(verbs.changed));
    expect(posts(fetched.calls)).toEqual([]);
    expect(titles(region)).toHaveLength(2);
  } finally {
    vi.useRealTimers();
  }
});

it("ignores the Approve that slides up while the refresh still waits on the task list", async () => {
  const user = userEvent.setup();
  const t08 = task({ id: "t08", title: "First", status: "in_review", priority: "P1" });
  const t09 = task({ id: "t09", title: "Second", status: "in_review", priority: "P2" });
  let asked = [
    { ...delivery, task_id: "t08" },
    { ...delivery, task_id: "t09" },
  ];
  let posted = false;
  let release = () => {};
  const fetched = mockFetch({
    "GET /api/session": { json: SESSION },
    ...boardRoutes({ tasks: [t08, t09], proposals: [] }),
    "GET /api/approvals": () => ({ json: asked }),
    "GET /api/tasks": () =>
      posted
        ? new Promise((done) => {
            release = () => done({ json: [t08, t09] });
          })
        : { json: [t08, t09] },
    "POST /api/approvals/t08/resolve": () => {
      posted = true;
      asked = [{ ...delivery, task_id: "t09" }];
      return { json: {} };
    },
    "POST /api/approvals/t09/resolve": { json: {} },
  });
  renderApp("/");
  const region = within(await screen.findByRole("region", { name: dashboard.needsYou }));
  await user.click((await row(region, "First")).getByRole("button", { name: verbs.approve }));
  await waitFor(() => expect(region.queryByRole("link", { name: "First" })).toBeNull());
  await user.click((await row(region, "Second")).getByRole("button", { name: verbs.approve }));
  const sent = posts(fetched.calls);
  release();
  expect(sent).toEqual(["/api/approvals/t08/resolve"]);
});

it("ignores the Accept that slides up while the refresh still waits on events", async () => {
  const user = userEvent.setup();
  const p = (n: number) => task({ id: `p${n}`, title: `Idea ${n}`, status: "proposed" });
  const left = new Set([1, 2]);
  let posted = false;
  let release = () => {};
  const fetched = mockFetch({
    "GET /api/session": { json: SESSION },
    ...boardRoutes({ approvals: [], proposals: [] }),
    "GET /api/tasks": () => ({ json: [...left].map(p) }),
    "GET /api/events": () =>
      posted
        ? new Promise((done) => {
            release = () => done({ json: [] });
          })
        : { json: [] },
    "POST /api/tasks/p1/move": () => {
      posted = true;
      left.delete(1);
      return { json: p(1) };
    },
    "POST /api/tasks/p2/move": { json: p(2) },
  });
  renderApp("/");
  const region = within(await screen.findByRole("region", { name: ideas.title }));
  await user.click((await row(region, "Idea 1")).getByRole("button", { name: ideas.accept }));
  await waitFor(() => expect(region.queryByRole("link", { name: "Idea 1" })).toBeNull());
  await user.click((await row(region, "Idea 2")).getByRole("button", { name: ideas.accept }));
  const sent = posts(fetched.calls);
  release();
  expect(sent).toEqual(["/api/tasks/p1/move"]);
});

it("ignores a click-through from a confirmed request onto a proposed task", async () => {
  const user = userEvent.setup();
  const loop = task({ id: "t06", title: "Fix the loop", status: "in_progress" });
  const idea = task({ id: "p1", title: "Idea 1", status: "proposed" });
  let release = () => {};
  const fetched = mockFetch({
    "GET /api/session": { json: SESSION },
    ...boardRoutes({ tasks: [loop, idea], approvals: [cancellation], proposals: [] }),
    "POST /api/approvals/t06/resolve": new Promise((done) => {
      release = () => done({ json: {} });
    }),
    "POST /api/tasks/p1/move": { json: idea },
  });
  renderApp("/");
  const needs = within(await screen.findByRole("region", { name: dashboard.needsYou }));
  await user.click(
    (await row(needs, "Fix the loop")).getByRole("button", { name: verbs.approveCancel }),
  );
  await settle(); // the dialog is just open
  await user.click(
    within(screen.getByRole("dialog")).getByRole("button", { name: verbs.approveCancel }),
  );
  const proposed = within(await screen.findByRole("region", { name: ideas.title }));
  await user.click((await row(proposed, "Idea 1")).getByRole("button", { name: ideas.accept }));
  const sent = posts(fetched.calls);
  release();
  expect(sent).toEqual(["/api/approvals/t06/resolve"]);
});

it("ignores a click-through from a confirmed discard onto a request", async () => {
  const user = userEvent.setup();
  const rate = task({ id: "t08", title: "Rate limit", status: "in_review" });
  const idea = task({ id: "p1", title: "Idea 1", status: "proposed" });
  let release = () => {};
  const fetched = mockFetch({
    "GET /api/session": { json: SESSION },
    ...boardRoutes({ tasks: [rate, idea], approvals: [delivery], proposals: [] }),
    "POST /api/tasks/p1/move": new Promise((done) => {
      release = () => done({ json: idea });
    }),
    "POST /api/approvals/t08/resolve": { json: {} },
  });
  renderApp("/");
  const proposed = within(await screen.findByRole("region", { name: ideas.title }));
  await user.click((await row(proposed, "Idea 1")).getByRole("button", { name: ideas.discard }));
  const dialog = within(screen.getByRole("dialog"));
  await user.type(dialog.getByRole("textbox"), "No.");
  await user.click(dialog.getByRole("button", { name: ideas.discard }));
  const needs = within(await screen.findByRole("region", { name: dashboard.needsYou }));
  await user.click((await row(needs, "Rate limit")).getByRole("button", { name: verbs.approve }));
  const sent = posts(fetched.calls);
  release();
  expect(sent).toEqual(["/api/tasks/p1/move"]);
});

it("does not let the double click that opens a cancellation confirm it too", async () => {
  const user = userEvent.setup();
  const fetched = mockFetch({
    ...session,
    ...boardRoutes({ tasks: [loop], approvals: [cancellation], proposals: [] }),
    "POST /api/approvals/t06/resolve": { json: {} },
  });
  renderApp("/");
  const region = await card(dashboard.needsYou);
  await user.click(
    (await row(region, "Fix the loop")).getByRole("button", { name: verbs.approveCancel }),
  );
  const confirm = within(screen.getByRole("dialog")).getByRole("button", {
    name: verbs.approveCancel,
  });
  await user.click(confirm);
  expect(posts(fetched.calls)).toEqual([]);
  expect(screen.getByRole("dialog")).toBeInTheDocument();
  await settle();
  await user.click(confirm);
  await waitFor(() => expect(posts(fetched.calls)).toEqual(["/api/approvals/t06/resolve"]));
});
