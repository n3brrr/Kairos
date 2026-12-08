import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { messages } from "../../messages";
import { ACCESS, type Access, boardRoutes, PROPOSALS } from "../../test/board";
import { mockFetch, type Reply } from "../../test/mockFetch";
import { renderApp, SESSION } from "../../test/renderApp";
import { activityRows } from "./activity";

const { dashboard, shell } = messages;
const words = dashboard.needs;
const act = words.act;

const [enrol] = ACCESS as [Access];
const widen: Access = {
  ...enrol,
  id: "acc_2",
  kind: "widen",
  agent_id: "o1",
  agent_kind: "orchestrator",
  task_types: [],
  project_ids: ["lab"],
  code: null,
};
const BOARD = { tasks: [], approvals: [], proposals: [], access: [enrol] };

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
const needs = async () => within(await screen.findByRole("region", { name: dashboard.needsYou }));
const card = async (title: string) =>
  within((await (await needs()).findByText(title)).closest("article") as HTMLElement);
const ok: Reply = { json: {} };

it("shows who asks, for what, and the code to match with the terminal", async () => {
  open();
  const found = await card(words.access.enrol.agent("builder"));
  expect(found.getByText("kairos")).toBeInTheDocument();
  expect(found.getByText("bug, chore")).toBeInTheDocument();
  expect(found.getByText("A1B2C3")).toBeInTheDocument();
});

it("names an orchestrator as such, and shows no code when more access is asked", async () => {
  open({}, { ...BOARD, access: [widen] });
  const found = await card(words.access.widen("o1"));
  expect(found.getByText(words.access.orchestrator)).toBeInTheDocument();
  expect(found.getByText("lab")).toBeInTheDocument();
  expect(found.queryByText(words.access.code)).not.toBeInTheDocument();
});

it("approves an access request", async () => {
  const user = userEvent.setup();
  const fetched = open({ "POST /api/access-requests/acc_1/resolve": ok });
  const found = await card(words.access.enrol.agent("builder"));
  await user.click(found.getByRole("button", { name: act.approve }));
  await waitFor(() => expect(posts(fetched)).toHaveLength(1));
  expect(await posts(fetched)[0]?.json()).toEqual({ approve: true });
});

it("rejects an access request only with a note", async () => {
  const user = userEvent.setup();
  const fetched = open({ "POST /api/access-requests/acc_1/resolve": ok });
  const found = await card(words.access.enrol.agent("builder"));
  await user.click(found.getByRole("button", { name: act.reject }));
  const dialog = within(
    await screen.findByRole("dialog", { name: act.rejectTitle.access("builder") }),
  );
  expect(dialog.getByRole("button", { name: act.reject })).toBeDisabled();
  await user.type(dialog.getByRole("textbox"), "Not mine");
  await user.click(dialog.getByRole("button", { name: act.reject }));
  await waitFor(() => expect(posts(fetched)).toHaveLength(1));
  expect(await posts(fetched)[0]?.json()).toEqual({ approve: false, note: "Not mine" });
});

it("filters to access requests", async () => {
  const user = userEvent.setup();
  open({}, { ...BOARD, proposals: PROPOSALS });
  await (await needs()).findByText(words.openProject("Sandbox"));
  await user.click((await needs()).getByRole("button", { name: words.filters.access }));
  expect((await needs()).getByText(words.access.enrol.agent("builder"))).toBeInTheDocument();
  expect((await needs()).queryByText(words.openProject("Sandbox"))).not.toBeInTheDocument();
});

it("counts access requests in the sidebar", async () => {
  open();
  const nav = within(await screen.findByRole("navigation", { name: shell.mainNav }));
  expect(await nav.findByText(shell.pending)).toBeInTheDocument();
  expect(nav.getByRole("link", { name: new RegExp(messages.tabs.dashboard) })).toHaveTextContent(
    "1",
  );
});

it("says that approving a new project gives its proposer access", async () => {
  open({}, { ...BOARD, access: [], proposals: PROPOSALS });
  const found = await card(words.openProject("Sandbox"));
  expect(found.getByText(words.gives("o1"))).toBeInTheDocument();
});

it("does not say there is nothing to decide when the access list failed", async () => {
  open(
    { "GET /api/access-requests": { status: 500, json: { code: "x", message: "x", gates: [] } } },
    { tasks: [], approvals: [], proposals: [] },
  );
  const list = await needs();
  expect(await list.findByRole("alert")).toBeInTheDocument();
  expect(list.queryByText(words.none)).not.toBeInTheDocument();
});

it("keeps an agent's own request for access out of the recent activity", () => {
  const asked = {
    seq: 1,
    at: "2026-12-07T10:00:00Z",
    actor_kind: "agent",
    actor_id: "a1",
    type: "access_requested",
    entity_id: "acc_2",
    payload: {},
    reason: null,
  } as unknown as Parameters<typeof activityRows>[0][number];
  expect(activityRows([asked], [])).toEqual([]);
});
