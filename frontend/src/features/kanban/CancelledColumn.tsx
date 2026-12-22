import { useDroppable } from "@dnd-kit/core";
import { useState } from "react";
import { useHistory } from "../../api/queries";
import type { components } from "../../api/schema";
import { messages } from "../../messages";
import { Card, type CardFx } from "./Card";

type Task = components["schemas"]["TaskResponse"];

const { kanban, statuses } = messages;

/** A narrow strip until the owner opens it; only then is each card's history read. */
export function CancelledColumn({ tasks, fx }: { tasks: Task[]; fx: CardFx | null }) {
  const { setNodeRef, isOver } = useDroppable({ id: "cancelled" });
  const [open, setOpen] = useState(false);
  const over = isOver ? " over" : "";
  return (
    <section
      ref={setNodeRef}
      className={open ? `panel column${over}` : undefined}
      aria-label={statuses.cancelled}
      data-status="cancelled"
    >
      {open ? (
        <>
          <header>
            <span className="sd cancelled" aria-hidden="true" />
            <h2>{statuses.cancelled}</h2>
            <span className="column-count">{tasks.length}</span>
            <button type="button" className="btn ghost sm" onClick={() => setOpen(false)}>
              {kanban.collapse}
            </button>
          </header>
          <ul className="cards">
            {tasks.map((task) => (
              <CancelledCard key={task.id} task={task} fx={fx} />
            ))}
          </ul>
        </>
      ) : (
        <button type="button" className={`strip${over}`} onClick={() => setOpen(true)}>
          {kanban.cancelledStrip(tasks.length)}
        </button>
      )}
    </section>
  );
}

function CancelledCard({ task, fx }: { task: Task; fx: CardFx | null }) {
  const history = useHistory(task.id, true);
  const cancel = history.data
    ?.filter((event) => event.type === "status_changed" && event.payload.to === "cancelled")
    .at(-1);
  let note: string | null = null;
  if (cancel) {
    const who = cancel.actor_kind === "owner" ? kanban.you : cancel.actor_id;
    note = kanban.cancelledBy(who, cancel.reason);
  } else if (history.isError) {
    note = kanban.historyFailed;
  }
  return <Card task={task} note={note && <p className="card-note">{note}</p>} fx={fx} />;
}
