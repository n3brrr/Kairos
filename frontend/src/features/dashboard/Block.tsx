import type { UseQueryResult } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { messages } from "../../messages";

const { dashboard } = messages;

/**
 * The card every Dashboard block uses. It loads, fails and recovers on its own: a placeholder
 * until its lists arrive, Retry when there is nothing to show, and the old data while a refresh
 * fails (the banner under the header says so).
 */
export function Block({
  id,
  title,
  count,
  note,
  queries,
  partial = false,
  children,
}: {
  id: string;
  title: string;
  count?: ReactNode;
  note?: ReactNode;
  queries: readonly UseQueryResult<unknown>[];
  /** Its lists stand on their own: show what has arrived and say what could not be read. */
  partial?: boolean;
  children: () => ReactNode;
}) {
  const failed = queries.filter((query) => query.isError && query.data === undefined);
  const arrived = queries.filter((query) => query.data !== undefined).length;
  const ready = arrived === queries.length || (partial && arrived > 0);
  // Named by its title alone: the count beside it changes.
  return (
    <section
      id={id}
      className="panel surface block"
      aria-label={title}
      // Focusable from a script only: where the focus lands when a list empties.
      tabIndex={-1}
    >
      <div className="block-head">
        <h2>
          {title}
          {ready && count}
        </h2>
        {ready && note && <span className="block-note">{note}</span>}
      </div>
      {ready && children()}
      {failed.length > 0 && <Failed title={title} queries={failed} />}
      {!ready && failed.length === 0 && (
        <div className="placeholder" aria-busy="true">
          <span className="sr-only">{messages.loading}</span>
        </div>
      )}
    </section>
  );
}

export function Failed({
  title,
  queries,
}: {
  title: string;
  queries: readonly UseQueryResult<unknown>[];
}) {
  return (
    <div className="block-failed">
      <p role="alert">{dashboard.couldNotLoad(title)}</p>
      <button
        type="button"
        className="btn small"
        onClick={() => {
          for (const query of queries) void query.refetch();
        }}
      >
        {dashboard.retry}
      </button>
    </div>
  );
}
