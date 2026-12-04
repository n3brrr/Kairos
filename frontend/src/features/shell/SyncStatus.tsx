import { notifyManager, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { useAgents, useApprovals, useProjects, useProposals, useTasks } from "../../api/queries";
import { messages } from "../../messages";

/** How old the oldest list on screen is; a failed refresh says so in the warning color. */
export function SyncStatus() {
  const queries = [useProjects(), useTasks(), useAgents(), useApprovals(), useProposals()];
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const tick = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(tick);
  }, []);

  // Any list on screen, not only these: the events and the epics have their own reads.
  const client = useQueryClient();
  const failed = useSyncExternalStore(
    // Kept between renders: the one-second tick must not subscribe again each time.
    useCallback(
      (changed: () => void) => client.getQueryCache().subscribe(notifyManager.batchCalls(changed)),
      [client],
    ),
    () =>
      client
        .getQueryCache()
        .findAll({ type: "active" })
        .some((query) => query.state.status === "error"),
  );
  const stale = failed || queries.some((query) => query.isError);
  const updated = queries.map((query) => query.dataUpdatedAt);
  const waiting = updated.some((at) => at === 0);
  if (!stale && waiting) return <span className="sync">{messages.loading}</span>;
  const seconds = Math.max(0, Math.floor((now - Math.min(...updated)) / 1000));
  return (
    <span
      className="sync"
      data-stale={stale || undefined}
      title={stale ? messages.shell.staleDetail : undefined}
    >
      <span className="sync-dot" />
      {!stale && messages.shell.synced(seconds)}
      {stale && (waiting ? messages.shell.stale : messages.shell.lastSynced(seconds))}
    </span>
  );
}
