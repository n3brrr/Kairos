import { type ReactNode, useId } from "react";
import { messages } from "../../messages";
import { Icon } from "../../ui/Icon";
import { headId } from "./headId";

const words = messages.dashboard.needs.details;

/** Whether an item is open, and the way to change it. The list keeps it, so a poll does not. */
export type Opening = {
  open: boolean;
  onToggle: () => void;
  /** `leave` once the server took the request; `shake` once it refused. */
  fx?: "leave" | "shake" | undefined;
};

/** One request: its head, what was said and shown, and who asked. */
export function Item({
  id,
  itemKey,
  head,
  preview,
  impact,
  details,
  meta,
  actions,
  open,
  onToggle,
  fx,
}: {
  id?: string;
  itemKey: string;
  head: ReactNode;
  /** The short quote and one piece of evidence: the full text replaces them. */
  preview: ReactNode;
  impact?: ReactNode;
  /** Left out when the item already shows all there is: then there is nothing to open. */
  details?: () => ReactNode;
  meta: readonly (string | false | null | undefined)[];
  actions: ReactNode;
} & Opening) {
  const panel = useId();
  return (
    // Focusable from a script only: a side card sends the reader here.
    <article
      id={id}
      className={fx ? `req ${fx}` : "req"}
      tabIndex={-1}
      aria-labelledby={headId(itemKey)}
    >
      <div id={headId(itemKey)} className="req-head">
        {head}
      </div>
      {!open && preview}
      {impact}
      {details && (
        <button
          type="button"
          className="req-toggle"
          aria-expanded={open}
          aria-controls={open ? panel : undefined}
          onClick={onToggle}
        >
          <Icon name="chevron" />
          {open ? words.hide : words.show}
        </button>
      )}
      {details && open && (
        <div id={panel} className="req-details">
          {details()}
        </div>
      )}
      <div className="req-foot">
        <span className="req-meta">{meta.filter(Boolean).join(" · ")}</span>
        {actions}
      </div>
    </article>
  );
}
