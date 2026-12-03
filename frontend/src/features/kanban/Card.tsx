import { useDraggable } from "@dnd-kit/core";
import { createContext, type ReactNode, useContext } from "react";
import { openBlockers } from "../../api/blockers";
import { criteriaMet } from "../../api/derive";
import type { components } from "../../api/schema";
import { messages } from "../../messages";
import { Avatar } from "../../ui/Avatar";
import { Id, PriorityChip } from "../../ui/chips";
import { Icon } from "../../ui/Icon";
import { Progress } from "../../ui/Progress";

type Task = components["schemas"]["TaskResponse"];
type Status = components["schemas"]["Status"];

const { kanban } = messages;

/** What a card reads from the whole board, read once for all of them. */
export type BoardFacts = {
  statuses: ReadonlyMap<string, Status>;
  waiting: ReadonlySet<string>;
};

export const BoardFactsContext = createContext<BoardFacts>({
  statuses: new Map(),
  waiting: new Set(),
});

type Props = { task: Task; readOnly?: boolean; note?: ReactNode };

export function Card({ task, readOnly = false, note }: Props) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, isDragging } = useDraggable({
    id: task.id,
    data: { status: task.status },
    disabled: readOnly,
    attributes: { role: "article", roleDescription: kanban.drag.role },
  });
  return (
    <li>
      <article
        // The card is its own handle: Space on the id button inside it copies, and starts no drag.
        ref={(node) => {
          setNodeRef(node);
          setActivatorNodeRef(node);
        }}
        className="card surface"
        data-status={task.status}
        data-dragging={isDragging}
        aria-label={`${task.id} ${task.title}`}
        {...(readOnly ? {} : attributes)}
        {...listeners}
      >
        <CardFace task={task} note={note} />
      </article>
    </li>
  );
}

/** What is written on a card; the copy that follows the pointer shows the same. */
export function CardFace({ task, note }: { task: Task; note?: ReactNode }) {
  const { statuses, waiting } = useContext(BoardFactsContext);
  const blockers = openBlockers(task, statuses);
  const { met, total } = criteriaMet(task);
  return (
    <>
      <div className="card-head">
        <Id value={task.id} />
        <PriorityChip priority={task.priority} />
      </div>
      <p className="card-title" title={task.title}>
        {task.title}
      </p>
      {blockers.length > 0 && (
        <span className="badge">
          <Icon name="lock" size={11} stroke={2.4} />
          {kanban.blockedBy(blockers)}
        </span>
      )}
      {waiting.has(task.id) && <span className="badge waiting">{kanban.waitingApproval}</span>}
      {task.labels.length > 0 && (
        <ul className="card-labels">
          {task.labels.map((label) => (
            <li key={label}>{label}</li>
          ))}
        </ul>
      )}
      <div className="card-foot">
        <span className="assignee">
          <Avatar id={task.assignee} />
          {task.assignee ?? kanban.unassigned}
        </span>
        {total > 0 && (
          <span className="card-criteria" data-complete={met === total}>
            <Progress value={met} max={total} label={kanban.criteria(met, total)} />
            {`${met}/${total}`}
          </span>
        )}
      </div>
      {note}
    </>
  );
}
