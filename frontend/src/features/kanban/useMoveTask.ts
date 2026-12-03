/** Moving a task: the card goes at once, the server decides, and the card comes back if it says no. */
import { type QueryClient, useMutation, useQueryClient } from "@tanstack/react-query";
import { useCallback, useMemo } from "react";
import { api } from "../../api/client";
import { ApiProblem, unwrap } from "../../api/problem";
import { usePolling } from "../../api/queries";
import type { components } from "../../api/schema";

type Task = components["schemas"]["TaskResponse"];
type Status = components["schemas"]["Status"];

export type MoveOptions = { reason?: string; overrideReason?: string };
export type MoveResult =
  | { ok: true }
  | { ok: false; problem: ApiProblem; canOverride: boolean; needsReason: boolean };

type Move = MoveOptions & { taskId: string; to: Status; from: Status | undefined };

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

function replace(client: QueryClient, taskId: string, change: (task: Task) => Task) {
  client.setQueryData<Task[]>(TASKS, (tasks) =>
    tasks?.map((task) => (task.id === taskId ? change(task) : task)),
  );
}

export function useMoveTask() {
  const client = useQueryClient();
  const { pause, resume } = usePolling();
  // One move at a time reaches the server, in the order they were made.
  const { mutateAsync } = useMutation({
    scope: { id: "move-task" },
    mutationFn: ({ taskId, to, from, reason, overrideReason }: Move) =>
      unwrap(
        api.POST("/api/tasks/{task_id}/move", {
          params: { path: { task_id: taskId } },
          body: { to, expected_status: from, reason, override_reason: overrideReason },
        }),
      ),
  });

  const move = useCallback(
    async (taskId: string, to: Status, options: MoveOptions = {}): Promise<MoveResult> => {
      // A list already on its way is older than this move: it is dropped before the card moves.
      await client.cancelQueries({ queryKey: TASKS });
      // Nothing may be awaited between reading the status and writing the new one.
      const from = client.getQueryData<Task[]>(TASKS)?.find((task) => task.id === taskId)?.status;
      if (from === to) return { ok: true };
      const isNewest = nextMove(client, taskId);
      replace(client, taskId, (task) => ({ ...task, status: to }));
      pause();
      try {
        const saved = await mutateAsync({ taskId, to, from, ...options });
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
          canOverride: failure.code === "gate_failed",
          needsReason: failure.code === "reason_required",
        };
      } finally {
        resume();
      }
    },
    [client, mutateAsync, pause, resume],
  );

  return useMemo(() => ({ move }), [move]);
}
