/** The reads the Dashboard shares between its blocks. */
import {
  useAgents,
  useApprovals,
  useEpics,
  useEvents,
  useProjects,
  useProposals,
  useTasks,
} from "../../api/queries";
import { useNow } from "../../lib/useNow";

// The events route answers this many at most: a full read may have left some out.
export const EVENT_CAP = 200;

/** The last hundred events, whoever made them. */
export function useRecentEvents() {
  return useEvents({ limit: 100 });
}

/** Today's decisions on requests, since local midnight. */
export function useTodaysResolutions() {
  const midnight = useNow();
  midnight.setHours(0, 0, 0, 0);
  return useEvents({ type: "approval_resolved", since: midnight.toISOString(), limit: EVENT_CAP });
}

export function useDashboardLists() {
  return [
    useTasks(),
    useProjects(),
    useAgents(),
    useApprovals(),
    useProposals(),
    useTodaysResolutions(),
    useEpics(),
    useRecentEvents(),
  ] as const;
}
