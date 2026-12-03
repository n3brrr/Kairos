import { onlineManager, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { POLL_MS, usePolling, useTasks } from "../../api/queries";
import { makeQueryClient } from "../../api/queryClient";
import { TASKS, type Task } from "../../test/board";
import { mockFetch, type Reply } from "../../test/mockFetch";
import { useMoveTask } from "./useMoveTask";

afterEach(() => {
  vi.useRealTimers();
  onlineManager.setOnline(true);
});

const MOVE = "POST /api/tasks/t02/move";
const t02 = TASKS.find((task) => task.id === "t02") as Task;
const moved = (status: Task["status"]): Reply => ({ json: { ...t02, status } });
const refusal = (status: number, code: string, gates: object[] = []): Reply => ({
  status,
  json: { code, message: `refused: ${code}`, gates },
});

function held() {
  let release: (reply: Reply) => void = () => {};
  const reply = new Promise<Reply>((resolve) => {
    release = resolve;
  });
  return { reply, release: (value: Reply) => release(value) };
}

async function mount() {
  const client = makeQueryClient();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  const view = renderHook(() => ({ tasks: useTasks(), ...useMoveTask(), polling: usePolling() }), {
    wrapper,
  });
  await waitFor(() => expect(view.result.current.tasks.data).toBeDefined());
  const status = () => view.result.current.tasks.data?.find((task) => task.id === "t02")?.status;
  return { ...view, client, status };
}

const bodies = (calls: Request[]) =>
  Promise.all(calls.filter((call) => call.method === "POST").map((call) => call.json()));

const reads = (calls: Request[]) => calls.filter((call) => call.method === "GET").length;

it("shows the new status before the server answers, then keeps the server's task", async () => {
  const answer = held();
  const fetchMock = mockFetch({ "GET /api/tasks": { json: TASKS }, [MOVE]: answer.reply });
  const { result, status } = await mount();
  let outcome: Promise<unknown> = Promise.resolve();
  act(() => {
    outcome = result.current.move("t02", "ready");
  });
  await waitFor(() => expect(status()).toBe("ready"));
  await act(async () => {
    answer.release({ json: { ...t02, status: "ready", assignee: "a2" } });
    expect(await outcome).toEqual({ ok: true });
  });
  await waitFor(() =>
    expect(result.current.tasks.data?.find((task) => task.id === "t02")?.assignee).toBe("a2"),
  );
  expect(await bodies(fetchMock.calls)).toEqual([{ to: "ready", expected_status: "backlog" }]);
});

it("sends the reasons it is given", async () => {
  const fetchMock = mockFetch({ "GET /api/tasks": { json: TASKS }, [MOVE]: moved("cancelled") });
  const { result } = await mount();
  await act(() => result.current.move("t02", "cancelled", { reason: "r", overrideReason: "o" }));
  expect(await bodies(fetchMock.calls)).toEqual([
    { to: "cancelled", expected_status: "backlog", reason: "r", override_reason: "o" },
  ]);
});

it("returns the card and the gates when a gate fails, offering the override", async () => {
  const gates = [{ code: "no_criteria", message: "Needs a criterion." }];
  mockFetch({ "GET /api/tasks": { json: TASKS }, [MOVE]: refusal(409, "gate_failed", gates) });
  const { result, status } = await mount();
  const outcome = await act(() => result.current.move("t02", "ready"));
  expect(outcome).toMatchObject({ ok: false, canOverride: true, needsReason: false });
  expect(outcome.ok === false && outcome.problem.gates).toEqual(gates);
  await waitFor(() => expect(status()).toBe("backlog"));
});

it("does not offer to override a gate nobody may override", async () => {
  const gates = [{ code: "agent_busy", message: "Busy." }];
  mockFetch({ "GET /api/tasks": { json: TASKS }, [MOVE]: refusal(409, "gate_failed", gates) });
  const { result } = await mount();
  const outcome = await act(() => result.current.move("t02", "in_progress"));
  expect(outcome).toMatchObject({ ok: false, canOverride: false });
});

it("says the status the caller saw, even when the list has changed since", async () => {
  const fetchMock = mockFetch({ "GET /api/tasks": { json: TASKS }, [MOVE]: refusal(409, "stale") });
  const { result, status } = await mount();
  // The list says "backlog"; the owner was looking at "proposed" and drops on "backlog".
  const outcome = await act(() => result.current.move("t02", "backlog", { expected: "proposed" }));
  expect(outcome.ok === false && outcome.problem.code).toBe("stale");
  expect(await bodies(fetchMock.calls)).toEqual([{ to: "backlog", expected_status: "proposed" }]);
  await waitFor(() => expect(status()).toBe("backlog"));
});

it("asks for a reason when the server does", async () => {
  mockFetch({ "GET /api/tasks": { json: TASKS }, [MOVE]: refusal(422, "reason_required") });
  const { result, status } = await mount();
  const outcome = await act(() => result.current.move("t02", "cancelled"));
  expect(outcome).toMatchObject({ ok: false, canOverride: false, needsReason: true });
  await waitFor(() => expect(status()).toBe("backlog"));
});

it("returns the card and reads the list again when the task had moved meanwhile", async () => {
  const fetchMock = mockFetch({ "GET /api/tasks": { json: TASKS }, [MOVE]: refusal(409, "stale") });
  const { result } = await mount();
  const before = reads(fetchMock.calls);
  const outcome = await act(() => result.current.move("t02", "ready"));
  expect(outcome).toMatchObject({ ok: false, canOverride: false, needsReason: false });
  await waitFor(() => expect(reads(fetchMock.calls)).toBeGreaterThan(before));
});

it.each([
  ["a server error", () => Promise.resolve<Reply>({ status: 500, text: "boom" }), "unexpected"],
  ["a lost network", () => Promise.reject<Reply>(new TypeError("down")), "network"],
])("returns the card after %s", async (_, route, code) => {
  mockFetch({ "GET /api/tasks": { json: TASKS }, [MOVE]: route });
  const { result, status } = await mount();
  const outcome = await act(() => result.current.move("t02", "ready"));
  expect(outcome.ok === false && outcome.problem.code).toBe(code);
  await waitFor(() => expect(status()).toBe("backlog"));
});

it("is not undone by a list that was asked for before the move", async () => {
  const old = held();
  let asked = 0;
  mockFetch({
    "GET /api/tasks": () => (asked++ === 0 ? { json: TASKS } : old.reply),
    [MOVE]: moved("ready"),
  });
  const { result, status } = await mount();
  act(() => {
    void result.current.tasks.refetch();
  });
  await waitFor(() => expect(asked).toBe(2));
  await act(() => result.current.move("t02", "ready"));
  await act(async () => {
    old.release({ json: TASKS });
    await old.reply;
  });
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(status()).toBe("ready");
});

it("does not poll while a move is on its way", async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  const answer = held();
  const fetchMock = mockFetch({ "GET /api/tasks": { json: TASKS }, [MOVE]: answer.reply });
  const { result, status } = await mount();
  let outcome: Promise<unknown> = Promise.resolve();
  act(() => {
    outcome = result.current.move("t02", "ready");
  });
  await waitFor(() => expect(status()).toBe("ready"));
  await act(() => vi.advanceTimersByTimeAsync(POLL_MS * 3));
  expect(reads(fetchMock.calls)).toBe(1);
  expect(status()).toBe("ready");
  await act(async () => {
    answer.release(moved("ready"));
    await outcome;
  });
});

it("applies two moves in a row in order, each saying what it saw", async () => {
  const first = held();
  let posted = 0;
  const fetchMock = mockFetch({
    "GET /api/tasks": { json: TASKS },
    [MOVE]: () => (posted++ === 0 ? first.reply : moved("in_progress")),
  });
  const { result, status } = await mount();
  let outcomes: Promise<unknown> = Promise.resolve();
  act(() => {
    outcomes = Promise.all([
      result.current.move("t02", "ready"),
      result.current.move("t02", "in_progress"),
    ]);
  });
  await waitFor(() => expect(status()).toBe("in_progress"));
  expect(posted).toBe(1);
  await act(async () => {
    first.release(moved("ready"));
    await outcomes;
  });
  expect(await bodies(fetchMock.calls)).toEqual([
    { to: "ready", expected_status: "backlog" },
    { to: "in_progress", expected_status: "ready" },
  ]);
  await waitFor(() => expect(status()).toBe("in_progress"));
});

it("sends nothing for a move to the status the task has", async () => {
  const fetchMock = mockFetch({ "GET /api/tasks": { json: TASKS } });
  const { result } = await mount();
  expect(await act(() => result.current.move("t02", "backlog"))).toEqual({ ok: true });
  expect(fetchMock.calls).toHaveLength(1);
});

it("stops polling while paused and starts again after every pause has ended", async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  const fetchMock = mockFetch({ "GET /api/tasks": { json: TASKS } });
  const { result } = await mount();
  act(() => {
    result.current.polling.pause();
    result.current.polling.pause();
  });
  await act(() => vi.advanceTimersByTimeAsync(POLL_MS * 3));
  act(() => result.current.polling.resume());
  await act(() => vi.advanceTimersByTimeAsync(POLL_MS * 3));
  expect(fetchMock.calls).toHaveLength(1);
  act(() => result.current.polling.resume());
  await act(() => vi.advanceTimersByTimeAsync(POLL_MS));
  await waitFor(() => expect(fetchMock.calls.length).toBeGreaterThan(1));
});

// The server is on this computer: a browser that says it is offline can still reach it.
it("reads and moves while the browser says it is offline", async () => {
  onlineManager.setOnline(false);
  const fetchMock = mockFetch({ "GET /api/tasks": { json: TASKS }, [MOVE]: moved("ready") });
  const { result } = await mount();
  let outcome: unknown;
  act(() => {
    void result.current.move("t02", "ready").then((value) => {
      outcome = value;
    });
  });
  await waitFor(() => expect(outcome).toEqual({ ok: true }));
  expect(await bodies(fetchMock.calls)).toHaveLength(1);
});
