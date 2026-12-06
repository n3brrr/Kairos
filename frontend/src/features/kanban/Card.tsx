import { useDraggable } from "@dnd-kit/core";
import { createContext, type ReactNode, useContext, useEffect, useMemo, useRef } from "react";
import { Link } from "wouter";
import { openBlockers, statusesOf } from "../../api/blockers";
import { criteriaMet } from "../../api/derive";
import { useApprovals } from "../../api/queries";
import type { components } from "../../api/schema";
import { shortId } from "../../lib/format";
import { taskPath } from "../../lib/paths";
import { messages } from "../../messages";
import { Avatar } from "../../ui/Avatar";
import { Id, PriorityChip, StatusChip } from "../../ui/chips";
import { Icon } from "../../ui/Icon";
import { Progress } from "../../ui/Progress";

type Task = components["schemas"]["TaskResponse"];
type Status = components["schemas"]["Status"];

const { kanban } = messages;

// A card names this many blockers and counts the rest; all of them are in the title.
const NAMED = 2;
// A click this soon after a card was put down belongs to the drag.
const AFTER_DRAG_MS = 300;

/** What a card reads from the whole board, read once for all of them. */
export type BoardFacts = {
  statuses: ReadonlyMap<string, Status>;
  waiting: ReadonlySet<string>;
};

export const BoardFactsContext = createContext<BoardFacts>({
  statuses: new Map(),
  waiting: new Set(),
});

/** The facts of the cards, from every task loaded: a blocker may be in another project. */
export function useBoardFacts(all: readonly Task[]): BoardFacts {
  const approvals = useApprovals().data;
  return useMemo(
    () => ({
      statuses: statusesOf(all),
      waiting: new Set(
        approvals
          ?.filter((request) => request.kind === "delivery" && request.state === "pending")
          .map((request) => request.task_id),
      ),
    }),
    [all, approvals],
  );
}

type Props = { task: Task; readOnly?: boolean; byAgent?: boolean; note?: ReactNode };

export function Card({ task, readOnly = false, byAgent, note }: Props) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, isDragging } = useDraggable({
    id: task.id,
    data: { status: task.status },
    disabled: readOnly,
    attributes: { role: "article", roleDescription: kanban.drag.role },
  });
  // A drag that ends over its own title must not count as a click on it.
  const letGoAt = useRef(0);
  useEffect(() => {
    if (isDragging) letGoAt.current = Number.POSITIVE_INFINITY;
    else if (letGoAt.current === Number.POSITIVE_INFINITY) letGoAt.current = Date.now();
  }, [isDragging]);
  const open = {
    href: taskPath(task),
    guard: (event: { preventDefault(): void }) => {
      if (Date.now() - letGoAt.current < AFTER_DRAG_MS) event.preventDefault();
    },
  };
  return (
    <li>
      <article
        // The card is its own handle: Space on the id button inside it copies, and starts no drag.
        ref={(node) => {
          setNodeRef(node);
          setActivatorNodeRef(node);
        }}
        className="card"
        data-status={task.status}
        data-dragging={isDragging}
        data-readonly={readOnly || undefined}
        aria-label={`${task.id} ${task.title}`}
        {...(readOnly ? {} : attributes)}
        {...listeners}
      >
        <CardFace task={task} note={note} byAgent={byAgent} open={open} />
      </article>
    </li>
  );
}

/** What is written on a card; the copy that follows the pointer shows the same. */
export function CardFace({
  task,
  note,
  byAgent = false,
  open,
}: {
  task: Task;
  note?: ReactNode;
  /** Where a click on the title goes; the copy that follows the pointer has none. */
  open?: { href: string; guard: (event: { preventDefault(): void }) => void };
  /** Under its agent's column: the card says its status and leaves the agent to the column. */
  byAgent?: boolean;
}) {
  const { statuses, waiting } = useContext(BoardFactsContext);
  const blockers = openBlockers(task, statuses);
  const { met, total } = criteriaMet(task);
  const title = (
    <p className="card-title" title={task.title}>
      {open ? (
        <Link href={open.href} className="card-link" onClick={open.guard}>
          {task.title}
        </Link>
      ) : (
        task.title
      )}
    </p>
  );
  const name = byAgent ? (
    <span className="card-name">
      <Id value={task.id} />
      <StatusChip status={task.status} />
    </span>
  ) : (
    <Id value={task.id} />
  );
  // A cancelled task asks for nothing: its id, what it was and why it went.
  if (task.status === "cancelled") {
    return (
      <>
        <div className="card-head">{name}</div>
        {title}
        {note}
      </>
    );
  }
  return (
    <>
      <div className="card-head">
        {name}
        <PriorityChip priority={task.priority} />
      </div>
      {title}
      {blockers.length > 0 && (
        <span className="badge" title={kanban.blockedBy(blockers)}>
          <Icon name="lock" size={11} stroke={2.4} />
          {kanban.blockedBy(blockers.slice(0, NAMED).map(shortId), blockers.length - NAMED)}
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
        {!byAgent && (
          <span className="assignee">
            <Avatar id={task.assignee} />
            {task.assignee ?? kanban.unassigned}
          </span>
        )}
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
