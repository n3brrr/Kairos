import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { messages } from "../../messages";
import { APPROVALS, boardRoutes, PROPOSALS, task } from "../../test/board";
import { mockFetch, type Reply } from "../../test/mockFetch";
import { renderApp, SESSION } from "../../test/renderApp";
import { SETTLE_MS } from "./useSettle";

const { dashboard } = messages;
const words = dashboard.needs;
const act = words.act;
const ideas = dashboard.proposed;

const [delivery, cancellation] = APPROVALS as [
  (typeof APPROVALS)[number],
  (typeof APPROVALS)[number],
];
const [proposal] = PROPOSALS as [(typeof PROPOSALS)[number]];

const rate = task({ id: "t08", title: "Rate limit", status: "in_review" });
const loop = task({ id: "t06", title: "Fix the loop", status: "in_progress" });
const waiting = task({ id: "t11", title: "Document", blocked_by: ["t06"] });
const idea = task({
  id: "t01",
  title: "Dark mode",
  status: "proposed",
  created_by: "a1",
  criteria: [{ id: "c", text: "c", evidence: [] }],
});
const BOARD = {
  tasks: [rate, loop, waiting, idea],
  approvals: [delivery, cancellation],
  proposals: [proposal],
};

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
const posts = (fetched: ReturnType<typeof open>) =>
  fetched.calls.filter((call) => call.method === "POST");
const region = async (name: string) => within(await screen.findByRole("region", { name }));
async function item(title: string, name: string = dashboard.needsYou) {
  const found = await (await region(name))
    .findByRole("link", { name: title })
    .catch(async () => (await region(name)).findByText(title));
  return within(found.closest("article") as HTMLElement);
}
const sandbox = async () =>
  within(
    (await (await region(dashboard.needsYou)).findByText(words.openProject("Sandbox"))).closest(
      "article",
    ) as HTMLElement,
  );
const ok: Reply = { json: {} };
const refused = (code: string, message: string, extra = {}): Reply => ({
  status: 409,
  json: { code, message, gates: [], ...extra },
});

it("approves a delivery at once, and only once on a double click", async () => {
  const user = userEvent.setup();
  let release: (reply: Reply) => void = () => {};
  const held = new Promise<Reply>((done) => {
    release = done;
  });
  const fetched = open({ "POST /api/approvals/t08/resolve": held });
  const button = (await item("Rate limit")).getByRole("button", { name: act.approve });
  await user.dblClick(button);
  expect(button).toHaveAttribute("aria-disabled", "true");
  release(ok);
  await waitFor(() => expect(button).not.toHaveAttribute("aria-disabled", "true"));
  expect(posts(fetched)).toHaveLength(1);
  expect(await posts(fetched)[0]?.json()).toEqual({ approve: true });
});

it("approves a project at once", async () => {
  const user = userEvent.setup();
  const fetched = open({ "POST /api/proposals/1/resolve": ok });
  await user.click((await sandbox()).getByRole("button", { name: act.approve }));
  await waitFor(() => expect(posts(fetched)).toHaveLength(1));
  expect(await posts(fetched)[0]?.json()).toEqual({ approve: true });
});

it("asks before a cancellation, naming what stops waiting, and sends nothing if dismissed", async () => {
  const user = userEvent.setup();
  const fetched = open({ "POST /api/approvals/t06/resolve": ok });
  const article = await item("Fix the loop");
  expect(article.queryByRole("button", { name: act.approve })).not.toBeInTheDocument();
  await user.click(article.getByRole("button", { name: act.approveCancel }));
  const dialog = within(
    screen.getByRole("dialog", { name: act.cancelTitle("t06", "Fix the loop") }),
  );
  expect(dialog.getByText(act.unblocked("t11"))).toBeInTheDocument();
  expect(dialog.getByRole("button", { name: act.keep })).toHaveFocus();
  await user.click(dialog.getByRole("button", { name: act.keep }));
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(posts(fetched)).toHaveLength(0);
  await user.click(article.getByRole("button", { name: act.approveCancel }));
  await new Promise((done) => setTimeout(done, SETTLE_MS + 50)); // the dialog is just open
  await user.click(
    within(screen.getByRole("dialog")).getByRole("button", { name: act.approveCancel }),
  );
  await waitFor(() => expect(posts(fetched)).toHaveLength(1));
  expect(await posts(fetched)[0]?.json()).toEqual({ approve: true });
});

it("rejects with a note, which a blank cannot be", async () => {
  const user = userEvent.setup();
  const fetched = open({ "POST /api/approvals/t06/resolve": ok });
  await user.click((await item("Fix the loop")).getByRole("button", { name: act.reject }));
  const dialog = within(screen.getByRole("dialog", { name: act.rejectTitle.cancellation("t06") }));
  const confirm = dialog.getByRole("button", { name: act.reject });
  expect(confirm).toBeDisabled();
  await user.type(dialog.getByRole("textbox", { name: act.why }), "   ");
  expect(confirm).toBeDisabled();
  await user.type(dialog.getByRole("textbox", { name: act.why }), "Not fixed yet.  ");
  await user.click(confirm);
  await waitFor(() => expect(posts(fetched)).toHaveLength(1));
  expect(await posts(fetched)[0]?.json()).toEqual({ approve: false, note: "Not fixed yet." });
});

it("keeps a refused decision in place with the server's words, even once it is gone", async () => {
  const user = userEvent.setup();
  let answered = false;
  const fetched = open({
    "GET /api/approvals": () => ({ json: answered ? [cancellation] : [delivery, cancellation] }),
    "POST /api/approvals/t08/resolve": () => {
      answered = true;
      return refused("request_not_pending", "This request is no longer pending.");
    },
  });
  await user.click((await item("Rate limit")).getByRole("button", { name: act.approve }));
  const alert = await screen.findByRole("alert");
  expect(alert).toHaveTextContent(act.notApproved("This request is no longer pending."));
  await waitFor(() =>
    expect(fetched.calls.filter((c) => c.url.endsWith("/api/approvals")).length).toBeGreaterThan(1),
  );
  const article = await item("Rate limit");
  await waitFor(() =>
    expect(article.queryByRole("button", { name: act.approve })).not.toBeInTheDocument(),
  );
  await user.click(article.getByRole("button", { name: act.dismiss }));
  expect((await region(dashboard.needsYou)).queryByRole("link", { name: "Rate limit" })).toBeNull();
});

it("names the gates that stopped an approval", async () => {
  const user = userEvent.setup();
  open({
    "POST /api/approvals/t08/resolve": refused("gate_failed", "The task is not ready.", {
      gates: [{ code: "criteria_without_evidence", message: "A criterion has no evidence." }],
    }),
  });
  const article = await item("Rate limit");
  await user.click(article.getByRole("button", { name: act.approve }));
  expect(await article.findByRole("alert")).toHaveTextContent("A criterion has no evidence.");
});

it("keeps the item and its open details when the server cannot be reached", async () => {
  const user = userEvent.setup();
  open({
    "POST /api/approvals/t08/resolve": () => {
      throw new TypeError("offline");
    },
  });
  const article = await item("Rate limit");
  await user.click(article.getByRole("button", { name: words.details.show }));
  await user.click(article.getByRole("button", { name: act.approve }));
  expect(await article.findByRole("alert")).toHaveTextContent(messages.problems.network);
  expect(article.getByRole("heading", { name: words.details.summary })).toBeInTheDocument();
  expect(article.getByRole("button", { name: act.approve })).toBeInTheDocument();
});

it("leaves only the login when the session ends under an open dialog", async () => {
  const user = userEvent.setup();
  open({
    "POST /api/approvals/t06/resolve": {
      status: 401,
      json: { code: "not_authenticated", message: "Log in." },
    },
  });
  await user.click((await item("Fix the loop")).getByRole("button", { name: act.approveCancel }));
  await new Promise((done) => setTimeout(done, SETTLE_MS + 50)); // the dialog is just open
  await user.click(
    within(screen.getByRole("dialog")).getByRole("button", { name: act.approveCancel }),
  );
  expect(await screen.findByLabelText(/password/i)).toBeInTheDocument();
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(screen.queryByText("Fix the loop")).not.toBeInTheDocument();
});

it("shows the proposed tasks, outside the count of what waits", async () => {
  open();
  const card = await item("Dark mode", ideas.title);
  expect(card.getByText(/a1 · 1 criterion · Kairos/)).toBeInTheDocument();
  expect((await region(dashboard.needsYou)).queryByText("Dark mode")).not.toBeInTheDocument();
  const waitingFigure = within(await screen.findByRole("group", { name: dashboard.stats.waiting }));
  expect(await waitingFigure.findByRole("img", { name: "3" })).toBeInTheDocument();
});

it("accepts a proposed task to the backlog", async () => {
  const user = userEvent.setup();
  const fetched = open({ "POST /api/tasks/t01/move": { json: idea } });
  await user.click(
    (await item("Dark mode", ideas.title)).getByRole("button", { name: ideas.accept }),
  );
  await waitFor(() => expect(posts(fetched)).toHaveLength(1));
  expect(await posts(fetched)[0]?.json()).toEqual({ to: "backlog", expected_status: "proposed" });
});

it("discards one only after a reason", async () => {
  const user = userEvent.setup();
  const fetched = open({ "POST /api/tasks/t01/move": { json: idea } });
  await user.click(
    (await item("Dark mode", ideas.title)).getByRole("button", { name: ideas.discard }),
  );
  const dialog = within(
    screen.getByRole("dialog", { name: ideas.discardTitle("t01", "Dark mode") }),
  );
  expect(dialog.getByRole("button", { name: ideas.discard })).toBeDisabled();
  await user.type(dialog.getByRole("textbox"), "Not needed.");
  await user.click(dialog.getByRole("button", { name: ideas.discard }));
  await waitFor(() => expect(posts(fetched)).toHaveLength(1));
  expect(await posts(fetched)[0]?.json()).toEqual({
    to: "cancelled",
    expected_status: "proposed",
    reason: "Not needed.",
  });
});

it("says when a proposed task changed under the reader", async () => {
  const user = userEvent.setup();
  open({ "POST /api/tasks/t01/move": refused("stale", "The task changed.") });
  const card = await item("Dark mode", ideas.title);
  await user.click(card.getByRole("button", { name: ideas.accept }));
  expect(await card.findByRole("alert")).toHaveTextContent(ideas.notAccepted("The task changed."));
});

it("lists three ideas and counts the rest, and says when there is none", async () => {
  const many = Array.from({ length: 5 }, (_, n) =>
    task({ id: `p${n}`, title: `Idea ${n}`, status: "proposed" }),
  );
  open({}, { tasks: many, approvals: [], proposals: [] });
  const card = await region(ideas.title);
  expect(await card.findByText(dashboard.more(2))).toBeInTheDocument();
  expect(card.getAllByRole("article")).toHaveLength(3);
});

it("says there are no proposed tasks", async () => {
  open({}, { tasks: [], approvals: [], proposals: [] });
  expect(await (await region(ideas.title)).findByText(ideas.none)).toBeInTheDocument();
});
