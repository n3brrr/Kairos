/** Moving a task: the card goes at once, the server decides, and the card comes back if it says no. */
import { type QueryClient, useQueryClient } from "@tanstack/react-query";
import { useCallback, useMemo } from "react";
import { api } from "../../api/client";
import { ApiProblem, unwrap } from "../../api/problem";
import { usePolling } from "../../api/queries";
import type { components } from "../../api/schema";

type Task = components["schemas"]["TaskResponse"];
type Status = components["schemas"]["Status"];

export type MoveOptions = {
  reason?: string;
  overrideReason?: string;
  /** The status the owner was looking at, when it may differ from the list's by now. */
  expected?: Status;
};
export type MoveResult =
  | { ok: true }
  | { ok: false; problem: ApiProblem; canOverride: boolean; needsReason: boolean };

type Move = MoveOptions & { taskId: string; to: Status };

const TASKS = ["tasks"] as const;

// The newest move asked for each task: an older answer must not paint over a newer move.
const newest = new WeakMap<QueryClient, Map<string, number>>();

function nextMove(client: QueryClient, taskId: string): () => boolean {
  const moves = newest.get(client) ?? new Map<string, number>();
  newest.set(client, moves);
  const mine = (moves.get(taskId) ?? 0) + 1;
  moves.set(taskId, mine);
  return () => moves.get(taskId) === mine;
}

// One move at a time reaches the server, in the order they were made. The queue is kept here, not
// in the query cache: ending the session empties the cache, and a move waiting there would never
// run, nor let the polling go again.
const queues = new WeakMap<QueryClient, Promise<unknown>>();

function inTurn<T>(client: QueryClient, send: () => Promise<T>): Promise<T> {
  const before = queues.get(client) ?? Promise.resolve();
  const sent = before.catch(() => {}).then(send);
  queues.set(client, sent);
  return sent;
}

function send({ taskId, to, expected, reason, overrideReason }: Move): Promise<Task> {
  return unwrap(
    api.POST("/api/tasks/{task_id}/move", {
      params: { path: { task_id: taskId } },
      body: { to, expected_status: expected, reason, override_reason: overrideReason },
    }),
  );
}

function replace(client: QueryClient, taskId: string, change: (task: Task) => Task) {
  client.setQueryData<Task[]>(TASKS, (tasks) =>
    tasks?.map((task) => (task.id === taskId ? change(task) : task)),
  );
}

export function useMoveTask() {
  const client = useQueryClient();
  const { pause, resume } = usePolling();
  const move = useCallback(
    async (taskId: string, to: Status, options: MoveOptions = {}): Promise<MoveResult> => {
      // A list already on its way is older than this move: it is dropped before the card moves.
      await client.cancelQueries({ queryKey: TASKS });
      // Nothing may be awaited between reading the status and writing the new one.
      const from = client.getQueryData<Task[]>(TASKS)?.find((task) => task.id === taskId)?.status;
      const expected = options.expected ?? from;
      if (from === to && expected === from) return { ok: true };
      const isNewest = nextMove(client, taskId);
      replace(client, taskId, (task) => ({ ...task, status: to }));
      pause();
      try {
        const saved = await inTurn(client, () => send({ ...options, taskId, to, expected }));
        await client.cancelQueries({ queryKey: TASKS });
        if (isNewest()) replace(client, taskId, () => saved);
        void client.invalidateQueries({ queryKey: ["approvals"] });
        return { ok: true };
      } catch (failure) {
        if (!(failure instanceof ApiProblem)) throw failure;
        if (isNewest() && from !== undefined) {
          replace(client, taskId, (task) => ({ ...task, status: from }));
        }
        if (failure.code === "stale") void client.invalidateQueries({ queryKey: TASKS });
        return {
          ok: false,
          problem: failure,
          // An agent's one task at a time is not the owner's to override (domain/policy.py).
          canOverride:
            failure.code === "gate_failed" &&
            failure.gates.every((gate) => gate.code !== "agent_busy"),
          needsReason: failure.code === "reason_required",
        };
      } finally {
        resume();
      }
    },
    [client, pause, resume],
  );

  return useMemo(() => ({ move }), [move]);
}
