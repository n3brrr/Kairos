import type { components } from "../api/schema";
import { shortId } from "../lib/format";
import { messages } from "../messages";
import "./ui.css";

type Schemas = components["schemas"];

/** One shape per status, and its name for a reader; `label` is whether the word is drawn too. */
export function StatusChip({
  status,
  label = true,
}: {
  status: Schemas["Status"];
  label?: boolean;
}) {
  const name = messages.statuses[status];
  return (
    <span className={`${label ? "st" : "sd"} ${status}`} role="img" aria-label={name}>
      {label ? name : null}
    </span>
  );
}

/** Urgent priorities are drawn in a signal color; every priority is also text. */
export function PriorityChip({ priority }: { priority: Schemas["Priority"] }) {
  const urgent = priority === "P0" ? "p0" : priority === "P1" ? "p1" : "";
  return (
    <span className={`tag ${urgent}`.trim()} data-priority={priority}>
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
