import { screen, within } from "@testing-library/react";
import { messages } from "../../messages";
import { APPROVALS, boardRoutes, EMPTY_BOARD, PROPOSALS, task } from "../../test/board";
import { mockFetch } from "../../test/mockFetch";
import { renderApp, SESSION } from "../../test/renderApp";

const { dashboard, statuses } = messages;

function needsYou() {
  return screen.findByRole("region", { name: dashboard.needsYou });
}

it("lists the requests and proposals that wait for the owner", async () => {
  mockFetch({ "GET /api/session": { json: SESSION }, ...boardRoutes() });
  renderApp("/");
  const region = await needsYou();
  expect(await within(region).findByText("Rate-limit the token endpoint")).toBeInTheDocument();
  expect(within(region).getByText(dashboard.request("delivery", "a1"))).toBeInTheDocument();
  expect(within(region).getByText("All criteria have evidence.")).toBeInTheDocument();
  expect(within(region).getByText("Fix the login redirect loop")).toBeInTheDocument();
  expect(within(region).getByText(dashboard.request("cancellation", "a1"))).toBeInTheDocument();
  expect(
    within(region).getByText(dashboard.proposal("open_project", "sandbox")),
  ).toBeInTheDocument();
  expect(within(region).getByText("A scratch project to try ideas.")).toBeInTheDocument();
  expect(
    screen.getByRole("heading", { level: 1, name: messages.tabs.dashboard }),
  ).toBeInTheDocument();
  expect(within(region).getByRole("button", { name: "t08" })).toHaveAttribute("title", "t08");
});

it("counts the tasks per status and the blocked ones", async () => {
  mockFetch({ "GET /api/session": { json: SESSION }, ...boardRoutes() });
  renderApp("/");
  const region = await screen.findByRole("region", { name: dashboard.tasksByStatus });
  expect(await within(region).findByText(messages.count(statuses.backlog, 3))).toBeInTheDocument();
  expect(within(region).getByText(messages.count(statuses.in_progress, 1))).toBeInTheDocument();
  expect(within(region).getByText(messages.count(statuses.ready, 1))).toBeInTheDocument();
  expect(within(region).getByText(dashboard.blocked(1))).toBeInTheDocument();
});

it("leaves out the reason line of a request that has none", async () => {
  const [first] = APPROVALS;
  if (!first) throw new Error("fixture");
  mockFetch({
    "GET /api/session": { json: SESSION },
    ...boardRoutes({ approvals: [{ ...first, reason: "" }], proposals: [] }),
  });
  renderApp("/");
  const region = await needsYou();
  const item = (await within(region).findByText(dashboard.request("delivery", "a1"))).closest("li");
  expect(item?.querySelectorAll("span:empty")).toHaveLength(0);
});

it("says nothing needs the owner when both queues are empty", async () => {
  mockFetch({ "GET /api/session": { json: SESSION }, ...EMPTY_BOARD });
  renderApp("/");
  const region = await needsYou();
  expect(await within(region).findByText(dashboard.nothingNeedsYou)).toBeInTheDocument();
});

it("says the data could not be loaded instead of showing an empty queue", async () => {
  mockFetch({
    "GET /api/session": { json: SESSION },
    ...boardRoutes(),
    "GET /api/approvals": { status: 500, text: "boom" },
  });
  renderApp("/");
  const region = await needsYou();
  expect(await within(region).findByRole("alert")).toHaveTextContent(messages.preview.failed);
  expect(within(region).queryByText(dashboard.nothingNeedsYou)).not.toBeInTheDocument();
});

it("counts as blocked only a task whose blocker is still open", async () => {
  const tasks = [
    task({ id: "open", title: "Open blocker", status: "in_progress" }),
    task({ id: "finished", title: "Done blocker", status: "done" }),
    task({ id: "dropped", title: "Cancelled blocker", status: "cancelled" }),
    task({ id: "w1", title: "Waits on an open task", blocked_by: ["open"] }),
    task({ id: "w2", title: "Waits on a done task", blocked_by: ["finished"] }),
    task({ id: "w3", title: "Waits on a cancelled task", blocked_by: ["dropped"] }),
    task({ id: "w4", title: "Waits on an unknown task", blocked_by: ["ghost"] }),
  ];
  mockFetch({ "GET /api/session": { json: SESSION }, ...boardRoutes({ tasks }) });
  renderApp("/");
  const region = await screen.findByRole("region", { name: dashboard.tasksByStatus });
  expect(await within(region).findByText(dashboard.blocked(2))).toBeInTheDocument();
});

it("still lists the requests when the proposals cannot be loaded", async () => {
  mockFetch({
    "GET /api/session": { json: SESSION },
    ...boardRoutes(),
    "GET /api/proposals": { status: 500, text: "boom" },
  });
  renderApp("/");
  const region = await needsYou();
  expect(await within(region).findByText("All criteria have evidence.")).toBeInTheDocument();
  expect(within(region).getByRole("alert")).toHaveTextContent(messages.preview.failed);
});

it("shows the status a change-status proposal asks for", async () => {
  const [base] = PROPOSALS;
  if (!base) throw new Error("fixture");
  const proposal = {
    ...base,
    kind: "change_status" as const,
    project_id: "lab",
    title: null,
    area: null,
    target_status: "active" as const,
  };
  mockFetch({
    "GET /api/session": { json: SESSION },
    ...boardRoutes({ approvals: [], proposals: [proposal] }),
  });
  renderApp("/");
  const region = await needsYou();
  expect(
    await within(region).findByText(dashboard.proposal("change_status", "lab", "active")),
  ).toBeInTheDocument();
});
