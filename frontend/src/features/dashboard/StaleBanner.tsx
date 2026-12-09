import type { UseQueryResult } from "@tanstack/react-query";
import { timeOfDay } from "../../lib/format";
import { messages } from "../../messages";

const { dashboard } = messages;

/** Says once, under the header, that what is on screen could not be read again. */
export function StaleBanner({ lists }: { lists: readonly UseQueryResult<unknown>[] }) {
  const stale = lists.filter((query) => query.isError && query.data !== undefined);
  if (stale.length === 0) return null;
  const since = Math.min(...stale.map((query) => query.dataUpdatedAt));
  return (
    <div className="stale-banner banner">
      <p role="status">{dashboard.staleSince(timeOfDay(since))}</p>
      <button
        type="button"
        className="btn small"
        onClick={() => {
          for (const query of stale) void query.refetch();
        }}
      >
        {dashboard.retry}
      </button>
    </div>
  );
}
