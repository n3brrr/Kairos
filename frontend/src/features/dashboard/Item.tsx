import type { ReactNode } from "react";

/** One request: its head, what was said and shown, and who asked. */
export function Item({
  id,
  head,
  children,
  meta,
}: {
  id?: string;
  head: ReactNode;
  children: ReactNode;
  meta: readonly (string | false | null | undefined)[];
}) {
  return (
    // Focusable from a script only: a side card sends the reader here.
    <article id={id} className="req" tabIndex={-1}>
      <div className="req-head">{head}</div>
      {children}
      <div className="req-foot">
        <span className="req-meta">{meta.filter(Boolean).join(" · ")}</span>
      </div>
    </article>
  );
}
