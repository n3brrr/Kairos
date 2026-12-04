import { focusManager, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, waitFor } from "@testing-library/react";
import { AGENTS, APPROVALS, boardRoutes, PROJECTS, PROPOSALS, TASKS } from "../test/board";
import { mockFetch } from "../test/mockFetch";
import {
  POLL_MS,
  STATUS_ORDER,
  useAgents,
  useApprovals,
  useEpics,
  useProjects,
  useProposals,
  useTasks,
} from "./queries";
import { makeQueryClient } from "./queryClient";

afterEach(() => {
  vi.useRealTimers();
  focusManager.setFocused(undefined);
});

function countByPath(calls: Request[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const call of calls) {
    const path = new URL(call.url).pathname;
    counts[path] = (counts[path] ?? 0) + 1;
  }
  return counts;
}

const EACH = (times: number) => ({
  "/api/projects": times,
  "/api/tasks": times,
  "/api/agents": times,
  "/api/approvals": times,
  "/api/proposals": times,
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
  expect(countByPath(fetchMock.calls)).toEqual(EACH(2));
});

it("does not poll while the tab is hidden, and refetches when it comes back", async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  const fetchMock = mockFetch(boardRoutes());
  mount();
  await waitFor(() => expect(fetchMock.calls).toHaveLength(5));
  act(() => focusManager.setFocused(false));
  await act(() => vi.advanceTimersByTimeAsync(POLL_MS * 3));
  expect(fetchMock.calls).toHaveLength(5);
  act(() => focusManager.setFocused(true));
  await waitFor(() => expect(countByPath(fetchMock.calls)).toEqual(EACH(2)));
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

function Epics() {
  return <pre>{JSON.stringify(useEpics().data ?? null)}</pre>;
}

it("reads the epics from their route, and polls them", async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  const epics = [{ id: "ui", project_id: "kairos", title: "Owner UI" }];
  const fetchMock = mockFetch({ "GET /api/epics": { json: epics } });
  render(
    <QueryClientProvider client={makeQueryClient()}>
      <Epics />
    </QueryClientProvider>,
  );
  expect(await screen.findByText(JSON.stringify(epics))).toBeInTheDocument();
  await act(() => vi.advanceTimersByTimeAsync(POLL_MS));
  await waitFor(() => expect(fetchMock.calls).toHaveLength(2));
});
