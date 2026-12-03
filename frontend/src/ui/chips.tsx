import type { components } from "../api/schema";
import { shortId } from "../lib/format";
import { messages } from "../messages";
import "./ui.css";

type Schemas = components["schemas"];

export function StatusChip({ status }: { status: Schemas["Status"] }) {
  return (
    <span className="chip status" data-status={status}>
      <span className="dot" />
      {messages.statuses[status]}
    </span>
  );
}

export function PriorityChip({ priority }: { priority: Schemas["Priority"] }) {
  return (
    <span className="chip priority" data-priority={priority}>
      {priority}
    </span>
  );
}

/** An id in mono: cut when long, whole in its title, copied by a click. */
export function Id({ value }: { value: string }) {
  // The clipboard can be missing or refuse; the whole id stays readable in the title.
  const copy = () => navigator.clipboard?.writeText(value).catch(() => {});
  return (
    <button type="button" className="id mono" title={value} onClick={copy}>
      {shortId(value)}
    </button>
  );
}
