import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { POLL_MS } from "../../api/queries";
import { messages } from "../../messages";
import { AGENTS, boardRoutes, type Token } from "../../test/board";
import { mockFetch } from "../../test/mockFetch";
import { renderApp, SESSION } from "../../test/renderApp";

const { others } = messages;

afterEach(() => {
  vi.useRealTimers();
});

const TOKENS: Token[] = [
  {
    id: "tok_live",
    agent_id: "a1",
    via: null,
    created_at: "2026-12-01T10:00:00Z",
    last_used_at: null,
    revoked_at: null,
  },
  {
    id: "tok_old",
    agent_id: "a1",
    via: "explorer",
    created_at: "2026-11-26T10:00:00Z",
    last_used_at: "2026-11-27T10:00:00Z",
    revoked_at: "2026-11-28T10:00:00Z",
  },
];

function open(extra: Parameters<typeof mockFetch>[0] = {}, tokens: Token[] = TOKENS) {
  return mockFetch({
    "GET /api/session": { json: SESSION },
    ...boardRoutes({ tokens }),
    ...extra,
  });
}

it("lists each agent with its kind, scope, queue and active tokens", async () => {
  open();
  renderApp("/others");
  const a1 = (await screen.findByText("a1", { selector: ".who" })).closest("tr") as HTMLElement;
  const rows = screen.getAllByRole("row");
  const cells = within(a1).getAllByRole("cell");
  expect(cells[2]).toHaveTextContent("bug, chore");
  expect(cells[3]).toHaveTextContent("Kairos");
  expect(cells[4]).toHaveTextContent(/^\d+ of 3$/);
  expect(cells[5]).toHaveTextContent("1");
  const o1 = rows.find((row) => within(row).queryByText("o1", { selector: ".who" }));
  const orchestrator = within(o1 as HTMLElement).getAllByRole("cell");
  expect(orchestrator[4]).toHaveTextContent(others.none);
});

it("reads an empty scope as none and every type as all", async () => {
  const wide = {
    id: "a3",
    kind: "agent" as const,
    allowed_task_types: ["bug", "feature", "chore", "research", "personal"],
    allowed_project_ids: [],
    queue_limit: 2,
  };
  open({ ...boardRoutes({ agents: [wide] }), "GET /api/tokens": { json: [] } });
  renderApp("/others");
  const row = (await within(await screen.findByRole("main")).findByText("a3")).closest(
    "tr",
  ) as HTMLElement;
  const cells = within(row).getAllByRole("cell");
  expect(cells[2]).toHaveTextContent(others.all);
  expect(cells[3]).toHaveTextContent(others.none);
});

it("leaves the tokens column blank, not zero, when tokens cannot be read", async () => {
  open({ "GET /api/tokens": { status: 500, text: "boom" } });
  renderApp("/others");
  // Blank is also what loading looks like: wait for the failure before looking.
  expect(
    await screen.findByText(messages.dashboard.couldNotLoad(others.tokens)),
  ).toBeInTheDocument();
  const row = (await screen.findByText("a1", { selector: ".who" })).closest("tr") as HTMLElement;
  expect(within(row).getAllByRole("cell")[5]).toBeEmptyDOMElement();
});

it("registers an agent and shows its row", async () => {
  const added = {
    id: "a9",
    kind: "agent",
    allowed_task_types: ["bug"],
    allowed_project_ids: ["kairos"],
    queue_limit: 2,
  };
  let registered = false;
  const fetch = open({
    "POST /api/agents": () => {
      registered = true;
      return { json: added };
    },
    "GET /api/agents": () => ({ json: registered ? [...AGENTS, added] : AGENTS }),
  });
  renderApp("/others");
  const user = userEvent.setup();
  await user.click(await screen.findByRole("button", { name: others.register }));
  const dialog = within(await screen.findByRole("dialog"));
  await user.type(dialog.getByLabelText(others.registerForm.id), "a9");
  await user.click(dialog.getByLabelText("Bug"));
  await user.click(dialog.getByLabelText("Kairos"));
  await user.clear(dialog.getByLabelText(new RegExp(others.registerForm.limit)));
  await user.type(dialog.getByLabelText(new RegExp(others.registerForm.limit)), "2");
  await user.click(dialog.getByRole("button", { name: others.registerForm.submit }));
  expect(await within(await screen.findByRole("main")).findByText("a9")).toBeInTheDocument();
  const post = fetch.calls.find((call) => call.method === "POST");
  expect(await post?.json()).toEqual({
    id: "a9",
    kind: "agent",
    allowed_task_types: ["bug"],
    allowed_project_ids: ["kairos"],
    queue_limit: 2,
  });
});

it.each(["0", "1001", "1.5"])("does not send a queue limit of %s", async (value) => {
  const fetch = open({ "POST /api/agents": { json: AGENTS[1] } });
  renderApp("/others");
  const user = userEvent.setup();
  await user.click(await screen.findByRole("button", { name: others.register }));
  const dialog = within(await screen.findByRole("dialog"));
  await user.type(dialog.getByLabelText(others.registerForm.id), "a9");
  const limit = dialog.getByLabelText(new RegExp(others.registerForm.limit));
  await user.clear(limit);
  await user.type(limit, value);
  expect(dialog.getByRole("button", { name: others.registerForm.submit })).toBeDisabled();
  expect(fetch.calls.some((call) => call.method === "POST")).toBe(false);
});

it("shows already_exists inside the dialog and keeps it open", async () => {
  open({
    "POST /api/agents": {
      status: 409,
      json: { code: "already_exists", message: "a1 already exists." },
    },
  });
  renderApp("/others");
  const user = userEvent.setup();
  await user.click(await screen.findByRole("button", { name: others.register }));
  const dialog = within(await screen.findByRole("dialog"));
  await user.type(dialog.getByLabelText(others.registerForm.id), "a1");
  await user.click(dialog.getByRole("button", { name: others.registerForm.submit }));
  expect(await dialog.findByRole("alert")).toHaveTextContent("a1 already exists.");
});

it("keeps the data and says so when a later poll fails", async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  let polls = 0;
  open({
    "GET /api/agents": () => (++polls === 1 ? { json: AGENTS } : { status: 500, text: "boom" }),
  });
  renderApp("/others");
  expect(await screen.findByText("o1", { selector: ".who" })).toBeInTheDocument();
  await act(() => vi.advanceTimersByTimeAsync(POLL_MS));
  // The toast region is always there, empty: the notice is the one that says something.
  await waitFor(() =>
    expect(screen.getAllByRole("status").some((region) => region.textContent !== "")).toBe(true),
  );
  expect(screen.getByText("o1", { selector: ".who" })).toBeInTheDocument();
});

it("says when no agent is registered", async () => {
  open({ "GET /api/agents": { json: [] } });
  renderApp("/others");
  expect(await screen.findByText(others.noAgents, { selector: "main p" })).toBeInTheDocument();
});
