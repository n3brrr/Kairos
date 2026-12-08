/** The board's lists, read through the API layer and polled while the tab is visible. */
import { type QueryClient, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useMemo, useSyncExternalStore } from "react";
import { api } from "./client";
import { unwrap } from "./problem";
import type { components } from "./schema";

export const POLL_MS = 5000;

/** The seven stored statuses in the order of the board's columns. */
export const STATUS_ORDER: readonly components["schemas"]["Status"][] = [
  "proposed",
  "backlog",
  "ready",
  "in_progress",
  "in_review",
  "done",
  "cancelled",
];

/** How many things hold the polling back (a drag, a move on its way), per query cache. */
function makePause() {
  let holds = 0;
  const listeners = new Set<() => void>();
  const change = (by: number) => {
    holds = Math.max(0, holds + by);
    for (const listener of listeners) listener();
  };
  return {
    pause: () => change(1),
    resume: () => change(-1),
    paused: () => holds > 0,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

const pauses = new WeakMap<QueryClient, ReturnType<typeof makePause>>();

function usePause() {
  const client = useQueryClient();
  const found = pauses.get(client) ?? makePause();
  pauses.set(client, found);
  return found;
}

/** Hold the polling while the screen is ahead of the server. Every `pause` needs its `resume`. */
export function usePolling(): { pause(): void; resume(): void } {
  const { pause, resume } = usePause();
  return useMemo(() => ({ pause, resume }), [pause, resume]);
}

// A hidden tab does not poll; coming back to it refetches at once.
function usePolled() {
  const { subscribe, paused } = usePause();
  const held = useSyncExternalStore(subscribe, paused);
  return {
    refetchInterval: held ? (false as const) : POLL_MS,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: !held,
  };
}

export function useProjects() {
  return useQuery({
    queryKey: ["projects"],
    queryFn: () => unwrap(api.GET("/api/projects")),
    ...usePolled(),
  });
}

export function useTasks() {
  return useQuery({
    queryKey: ["tasks"],
    queryFn: () => unwrap(api.GET("/api/tasks")),
    ...usePolled(),
  });
}

export function useAgents() {
  return useQuery({
    queryKey: ["agents"],
    queryFn: () => unwrap(api.GET("/api/agents")),
    ...usePolled(),
  });
}

export function useTokens() {
  return useQuery({
    queryKey: ["tokens"],
    queryFn: () => unwrap(api.GET("/api/tokens")),
    ...usePolled(),
  });
}

export function useApprovals() {
  return useQuery({
    queryKey: ["approvals"],
    queryFn: () => unwrap(api.GET("/api/approvals")),
    ...usePolled(),
  });
}

export function useProposals() {
  return useQuery({
    queryKey: ["proposals"],
    queryFn: () => unwrap(api.GET("/api/proposals")),
    ...usePolled(),
  });
}

export function useAccessRequests() {
  return useQuery({
    queryKey: ["access"],
    queryFn: () => unwrap(api.GET("/api/access-requests")),
    ...usePolled(),
  });
}

export function useEpics() {
  return useQuery({
    queryKey: ["epics"],
    queryFn: () => unwrap(api.GET("/api/epics")),
    ...usePolled(),
  });
}

type EventQuery = {
  type?: components["schemas"]["EventType"];
  since?: string;
  limit?: number;
};

export function useEvents({ type, since, limit }: EventQuery = {}) {
  return useQuery({
    queryKey: ["events", type ?? null, since ?? null, limit ?? null],
    queryFn: () => unwrap(api.GET("/api/events", { params: { query: { type, since, limit } } })),
    ...usePolled(),
  });
}

/** One task's events. Polled only on the task's own page; elsewhere it is read on request. */
export function useHistory(taskId: string, enabled: boolean, polled = false) {
  const polling = usePolled();
  return useQuery({
    queryKey: ["history", taskId],
    queryFn: () =>
      unwrap(api.GET("/api/tasks/{task_id}/history", { params: { path: { task_id: taskId } } })),
    enabled,
    ...(polled ? polling : {}),
  });
}

/** One task's comments, oldest first. */
export function useComments(taskId: string) {
  return useQuery({
    queryKey: ["comments", taskId],
    queryFn: () =>
      unwrap(api.GET("/api/tasks/{task_id}/comments", { params: { path: { task_id: taskId } } })),
    ...usePolled(),
  });
}

/** Whether the event chain still holds. Read when the page opens, not polled. */
export function useHistoryCheck() {
  return useQuery({
    queryKey: ["history-check"],
    queryFn: () => unwrap(api.GET("/api/history/verify")),
    refetchOnWindowFocus: false,
  });
}

// What an edit or a comment adds to: the task itself and what is read off the event log.
const WRITTEN = ["tasks", "history", "history-check", "events"];

function useRefreshWritten() {
  const client = useQueryClient();
  return useCallback(
    () => Promise.all(WRITTEN.map((key) => client.invalidateQueries({ queryKey: [key] }))),
    [client],
  );
}

/** The fields to change; the server reads only the ones sent, though the generator lists them all. */
export type TaskChanges = Partial<components["schemas"]["UpdateTaskRequest"]>;

/** Edit fields in place: only the fields in `body` are sent. The server decides what it allows. */
export function useUpdateTask() {
  const refresh = useRefreshWritten();
  return useCallback(
    async (taskId: string, body: TaskChanges) => {
      try {
        return await unwrap(
          api.PATCH("/api/tasks/{task_id}", {
            params: { path: { task_id: taskId } },
            body: body as components["schemas"]["UpdateTaskRequest"],
          }),
        );
      } finally {
        void refresh();
      }
    },
    [refresh],
  );
}

/** Give a ready task to an agent. The server decides what it allows. */
export function useAssignTask() {
  const refresh = useRefreshWritten();
  return useCallback(
    async (taskId: string, agentId: string) => {
      try {
        return await unwrap(
          api.POST("/api/tasks/{task_id}/assign", {
            params: { path: { task_id: taskId } },
            body: { agent_id: agentId },
          }),
        );
      } finally {
        void refresh();
      }
    },
    [refresh],
  );
}

export function useUnassignTask() {
  const refresh = useRefreshWritten();
  return useCallback(
    async (taskId: string, reason: string) => {
      try {
        return await unwrap(
          api.POST("/api/tasks/{task_id}/unassign", {
            params: { path: { task_id: taskId } },
            body: { reason },
          }),
        );
      } finally {
        void refresh();
      }
    },
    [refresh],
  );
}

export function useAddComment() {
  const client = useQueryClient();
  const refresh = useRefreshWritten();
  return useCallback(
    async (taskId: string, text: string) => {
      try {
        return await unwrap(
          api.POST("/api/tasks/{task_id}/comments", {
            params: { path: { task_id: taskId } },
            body: { text },
          }),
        );
      } finally {
        void client.invalidateQueries({ queryKey: ["comments", taskId] });
        void refresh();
      }
    },
    [client, refresh],
  );
}

/** The owner's decision on a task's pending request. The server decides what it allows. */
export function useResolveApproval() {
  return useCallback(
    (taskId: string, body: components["schemas"]["ResolveRequest"]) =>
      unwrap(
        api.POST("/api/approvals/{task_id}/resolve", {
          params: { path: { task_id: taskId } },
          body,
        }),
      ),
    [],
  );
}

export function useResolveProposal() {
  return useCallback(
    (proposalId: number, body: components["schemas"]["ResolveRequest"]) =>
      unwrap(
        api.POST("/api/proposals/{proposal_id}/resolve", {
          params: { path: { proposal_id: proposalId } },
          body,
        }),
      ),
    [],
  );
}

export function useResolveAccess() {
  return useCallback(
    (requestId: string, body: components["schemas"]["ResolveRequest"]) =>
      unwrap(
        api.POST("/api/access-requests/{request_id}/resolve", {
          params: { path: { request_id: requestId } },
          body,
        }),
      ),
    [],
  );
}

// Everything a decision can change on screen.
const DECIDED = [
  "approvals",
  "proposals",
  "access",
  "tasks",
  "projects",
  "agents",
  "tokens",
  "events",
];

/** Read again what a decision may have changed, whether the server took it or not. */
export function useRefreshDecided() {
  const client = useQueryClient();
  return useCallback(
    () => Promise.all(DECIDED.map((key) => client.invalidateQueries({ queryKey: [key] }))),
    [client],
  );
}

/** The owner registers an agent profile; the lists that show it are read again. */
export function useRegisterAgent() {
  const client = useQueryClient();
  return useCallback(
    async (body: components["schemas"]["RegisterAgentRequest"]) => {
      const agent = await unwrap(api.POST("/api/agents", { body }));
      void client.invalidateQueries({ queryKey: ["agents"] });
      return agent;
    },
    [client],
  );
}

/**
 * Issue a token. A plain function, **not** `useMutation`: a mutation keeps its result in the
 * cache, and the secret must live only in the panel that shows it, once.
 */
export function useIssueToken() {
  const client = useQueryClient();
  return useCallback(
    async (agentId: string, via: string | null) => {
      try {
        return await unwrap(
          api.POST("/api/tokens", { body: { agent_id: agentId, via: via ?? null } }),
        );
      } finally {
        void client.invalidateQueries({ queryKey: ["tokens"] });
      }
    },
    [client],
  );
}

export function useRevokeToken() {
  const client = useQueryClient();
  return useCallback(
    async (tokenId: string) => {
      try {
        return await unwrap(
          api.POST("/api/tokens/{token_id}/revoke", { params: { path: { token_id: tokenId } } }),
        );
      } finally {
        void client.invalidateQueries({ queryKey: ["tokens"] });
      }
    },
    [client],
  );
}
