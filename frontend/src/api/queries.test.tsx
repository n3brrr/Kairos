import { QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, waitFor } from "@testing-library/react";
import { AGENTS, APPROVALS, boardRoutes, PROJECTS, PROPOSALS, TASKS } from "../test/board";
import { mockFetch } from "../test/mockFetch";
import {
  POLL_MS,
  STATUS_ORDER,
  useAgents,
  useApprovals,
  useProjects,
  useProposals,
  useTasks,
} from "./queries";
import { makeQueryClient } from "./queryClient";

afterEach(() => {
  vi.useRealTimers();
});

function Probe() {
  const results = {
    projects: useProjects().data,
    tasks: useTasks().data,
    agents: useAgents().data,
    approvals: useApprovals().data,
    proposals: useProposals().data,
  };
  const loaded = Object.values(results).every((data) => data !== undefined);
  return <pre>{loaded ? JSON.stringify(results) : "loading"}</pre>;
}

function mount() {
  return render(
    <QueryClientProvider client={makeQueryClient()}>
      <Probe />
    </QueryClientProvider>,
  );
}

it("reads each list from its route", async () => {
  mockFetch(boardRoutes());
  mount();
  await waitFor(() => expect(screen.queryByText("loading")).not.toBeInTheDocument());
  expect(JSON.parse(screen.getByText(/projects/).textContent ?? "")).toEqual({
    projects: PROJECTS,
    tasks: TASKS,
    agents: AGENTS,
    approvals: APPROVALS,
    proposals: PROPOSALS,
  });
});

it("polls every list again after POLL_MS", async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  const fetchMock = mockFetch(boardRoutes());
  mount();
  await waitFor(() => expect(fetchMock.calls).toHaveLength(5));
  await act(() => vi.advanceTimersByTimeAsync(POLL_MS));
  await waitFor(() => expect(fetchMock.calls).toHaveLength(10));
  const paths = fetchMock.calls.map((call) => new URL(call.url).pathname).sort();
  expect(new Set(paths)).toEqual(
    new Set(["/api/projects", "/api/tasks", "/api/agents", "/api/approvals", "/api/proposals"]),
  );
});

it("orders the statuses as the board's columns", () => {
  expect(STATUS_ORDER).toEqual([
    "proposed",
    "backlog",
    "ready",
    "in_progress",
    "in_review",
    "done",
    "cancelled",
  ]);
});
