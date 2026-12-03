import type { UseQueryResult } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { messages } from "../../messages";

/**
 * The states of one query: a loading line until the first answer, an error if there is none,
 * the data otherwise. A later poll that fails keeps the data on screen and says it may be stale.
 */
export function Loaded<T>({
  query,
  children,
}: {
  query: UseQueryResult<T>;
  children: (data: T) => ReactNode;
}) {
  if (query.data === undefined) {
    if (query.isError) return <p role="alert">{messages.preview.failed}</p>;
    return <p className="muted">{messages.loading}</p>;
  }
  return (
    <>
      {query.isError && <p role="alert">{messages.preview.refreshFailed}</p>}
      {children(query.data)}
    </>
  );
}

export function PreviewNote() {
  return <p className="muted">{messages.preview.note}</p>;
}
