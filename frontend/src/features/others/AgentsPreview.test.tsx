import { act, screen } from "@testing-library/react";
import { POLL_MS } from "../../api/queries";
import { messages } from "../../messages";
import { AGENTS, boardRoutes } from "../../test/board";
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
