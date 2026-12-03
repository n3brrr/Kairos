/** The board's lists, read through the API layer and polled while the tab is visible. */
import { useQuery } from "@tanstack/react-query";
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

// A hidden tab does not poll; coming back to it refetches at once.
const polled = {
  refetchInterval: POLL_MS,
  refetchIntervalInBackground: false,
  refetchOnWindowFocus: true,
} as const;

export function useProjects() {
  return useQuery({
    queryKey: ["projects"],
    queryFn: () => unwrap(api.GET("/api/projects")),
    ...polled,
  });
}

export function useTasks() {
  return useQuery({ queryKey: ["tasks"], queryFn: () => unwrap(api.GET("/api/tasks")), ...polled });
}

export function useAgents() {
  return useQuery({
    queryKey: ["agents"],
    queryFn: () => unwrap(api.GET("/api/agents")),
    ...polled,
  });
}

export function useApprovals() {
  return useQuery({
    queryKey: ["approvals"],
    queryFn: () => unwrap(api.GET("/api/approvals")),
    ...polled,
  });
}

export function useProposals() {
  return useQuery({
    queryKey: ["proposals"],
    queryFn: () => unwrap(api.GET("/api/proposals")),
    ...polled,
  });
}
