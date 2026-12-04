import type { ReactNode } from "react";
import { Link } from "wouter";
import type { components } from "../../api/schema";
import { shortId } from "../../lib/format";
import { taskPath } from "../../lib/paths";
import { messages } from "../../messages";
import { Id } from "../../ui/chips";

type Task = components["schemas"]["TaskResponse"];

/** A whole id is read, not copied: only a cut one earns the copy button. */
export function ShortId({ value }: { value: string }) {
  if (shortId(value) !== value) return <Id value={value} />;
  return <span className="id mono">{value}</span>;
}

/** A task on one line of a side card: its id and its title, which leads to it. */
export function TaskLine({ task, children }: { task: Task; children?: ReactNode }) {
  return (
    <div className="line">
      {children}
      <ShortId value={task.id} />
      <Link className="truncate" href={taskPath(task)} title={task.title}>
        {task.title}
      </Link>
    </div>
  );
}

/** The first of a list and, as text, how many it leaves out. */
export function Few<T>({
  items,
  limit,
  children,
}: {
  items: readonly T[];
  limit: number;
  children: (item: T) => ReactNode;
}) {
  return (
    <>
      <ul className="rows">{items.slice(0, limit).map(children)}</ul>
      {items.length > limit && (
        <p className="more">{messages.dashboard.more(items.length - limit)}</p>
      )}
    </>
  );
}
