import { act, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { POLL_MS } from "../../api/queries";
import { messages } from "../../messages";
import { AGENTS, type Agent, boardRoutes } from "../../test/board";
import { mockFetch } from "../../test/mockFetch";
import { renderApp, SESSION } from "../../test/renderApp";

const { others } = messages;

afterEach(() => {
  vi.useRealTimers();
});

it("lists every agent with its kind, scope and queue limit", async () => {
  mockFetch({ "GET /api/session": { json: SESSION }, ...boardRoutes() });
  renderApp("/others");
  expect(await screen.findByText("o1")).toBeInTheDocument();
  expect(screen.getByRole("heading", { level: 1, name: messages.tabs.others })).toBeInTheDocument();
  expect(screen.getByRole("img", { name: "a1" })).toBeInTheDocument();
  expect(screen.getByText(messages.preview.note)).toBeInTheDocument();
  expect(
    screen.getByText(others.agentMeta("orchestrator", ["bug", "feature"], ["kairos", "lab"], 5)),
  ).toBeInTheDocument();
  expect(screen.getByText("a1")).toBeInTheDocument();
  expect(
    screen.getByText(others.agentMeta("agent", ["bug", "chore"], ["kairos"], 3)),
  ).toBeInTheDocument();
});

it("says when no agent is registered", async () => {
  mockFetch({ "GET /api/session": { json: SESSION }, ...boardRoutes({ agents: [] }) });
  renderApp("/others");
  expect(await screen.findByText(others.noAgents)).toBeInTheDocument();
});

it("keeps the data and says so when a later poll fails", async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  let polls = 0;
  mockFetch({
    "GET /api/session": { json: SESSION },
    ...boardRoutes(),
    "GET /api/agents": () => (++polls === 1 ? { json: AGENTS } : { status: 500, text: "boom" }),
  });
  renderApp("/others");
  expect(await screen.findByText("o1")).toBeInTheDocument();
  await act(() => vi.advanceTimersByTimeAsync(POLL_MS));
  expect(await screen.findByRole("alert")).toHaveTextContent(messages.preview.refreshFailed);
  expect(screen.getByText("o1")).toBeInTheDocument();
});

it("shows an empty scope as none, because it allows nothing", async () => {
  const idle: Agent = {
    id: "a3",
    kind: "agent",
    allowed_task_types: [],
    allowed_project_ids: [],
    queue_limit: 1,
  };
  mockFetch({ "GET /api/session": { json: SESSION }, ...boardRoutes({ agents: [idle] }) });
  renderApp("/others");
  expect(await screen.findByText(others.agentMeta("agent", [], [], 1))).toHaveTextContent(
    /types: none · projects: none/,
  );
});

it("returns to the login when a poll answers 401, and shows no old data after", async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  let polls = 0;
  let release: () => void = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  mockFetch({
    "GET /api/session": { json: SESSION },
    "POST /api/session": { json: SESSION },
    ...boardRoutes(),
    "GET /api/agents": async () => {
      polls += 1;
      if (polls === 1) return { json: AGENTS };
      if (polls === 2) return { status: 401, json: { code: "unauthenticated", message: "x" } };
      await held;
      return { json: AGENTS };
    },
  });
  renderApp("/others");
  expect(await screen.findByText("o1")).toBeInTheDocument();
  await act(() => vi.advanceTimersByTimeAsync(POLL_MS));
  const password = await screen.findByLabelText(messages.login.password);
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  await user.type(password, "again");
  await user.click(screen.getByRole("button", { name: messages.login.submit }));
  const page = within(await screen.findByRole("main"));
  expect(await page.findByText(messages.loading)).toBeInTheDocument();
  expect(screen.queryByText("o1")).not.toBeInTheDocument();
  release();
  expect(await screen.findByText("o1")).toBeInTheDocument();
});
