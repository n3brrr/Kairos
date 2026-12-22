import { useDroppable } from "@dnd-kit/core";
import { useState } from "react";
import type { components } from "../../api/schema";
import { messages } from "../../messages";
import { Icon } from "../../ui/Icon";
import { Card } from "./Card";

type Task = components["schemas"]["TaskResponse"];
type Status = components["schemas"]["Status"];

export const SHOWN_DONE = 10;

/** One status of the board, and a place to drop a card. */
export function Column({
  status,
  tasks,
  newest,
  keep,
  onNew,
}: {
  status: Status;
  tasks: Task[];
  /** The done tasks that stay in sight: the latest by creation, whatever order is shown. */
  newest?: ReadonlySet<string>;
  /** A card the owner just moved: it is never folded away. */
  keep: string | null;
  onNew?: () => void;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: status });
  const [unfolded, setUnfolded] = useState(false);
  // Done only grows: the newest ten and the rest on request.
  const shown =
    status !== "done" || unfolded || !newest
      ? tasks
      : tasks.filter((task) => newest.has(task.id) || task.id === keep);
  const label = messages.statuses[status];
  return (
    <section
      ref={setNodeRef}
      className="panel surface column"
      aria-label={label}
      data-status={status}
      data-over={isOver}
    >
      <header>
        <span className={`sd ${status}`} aria-hidden="true" />
        <h2>{label}</h2>
        <span className="column-count">{tasks.length}</span>
      </header>
      <ul className="cards">
        {shown.map((task) => (
          <Card key={task.id} task={task} />
        ))}
      </ul>
      {shown.length < tasks.length && (
        <button type="button" className="btn ghost small" onClick={() => setUnfolded(true)}>
          {messages.kanban.more(tasks.length - shown.length)}
        </button>
      )}
      {onNew && (
        <button type="button" className="add-card" onClick={onNew}>
          <Icon name="plus" size={16} />
          {messages.kanban.newCard}
        </button>
      )}
    </section>
  );
}
