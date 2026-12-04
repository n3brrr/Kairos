import { dueSoon, urgentTasks } from "../../api/derive";
import { useEpics, useTasks } from "../../api/queries";
import type { components } from "../../api/schema";
import { formatDay } from "../../lib/format";
import { useNow } from "../../lib/useNow";
import { messages } from "../../messages";
import { PriorityChip, StatusChip } from "../../ui/chips";
import { Block } from "./Block";
import { NeedsYouLink } from "./reveal";
import { Few, TaskLine } from "./TaskLine";

type Task = components["schemas"]["TaskResponse"];

const { dashboard, kanban } = messages;
const SHOWN = 5;

export function UrgentCard() {
  const tasks = useTasks();
  // Only for their names: the card stands without them.
  const epics = useEpics().data ?? [];
  const urgent = urgentTasks(tasks.data ?? []);
  // One row per task: an urgent one says its due day where it already is.
  const now = useNow();
  const dueAll = dueSoon(tasks.data ?? [], now);
  const due = dueAll.filter((task) => !urgent.includes(task));
  const two = (n: number) => String(n).padStart(2, "0");
  const today = `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
  const when = (day: string) =>
    day < today ? dashboard.urgent.overdue(formatDay(day)) : dashboard.urgent.due(formatDay(day));
  const row = (task: Task) => {
    const held = [
      task.assignee ?? kanban.unassigned,
      epics.find((epic) => epic.id === task.parent_id)?.title,
    ]
      .filter(Boolean)
      .join(" · ");
    return (
      <li key={task.id}>
        <TaskLine task={task}>
          <PriorityChip priority={task.priority} />
        </TaskLine>
        <div className="line">
          <StatusChip status={task.status} />
          <NeedsYouLink taskId={task.id} />
          <span className="sub truncate" title={held}>
            {held}
          </span>
          {task.due_date && <span className="sub due">{when(task.due_date)}</span>}
        </div>
      </li>
    );
  };
  return (
    <Block
      id="urgent"
      title={dashboard.urgent.title}
      count={<span className="block-count">{urgent.length}</span>}
      note={dashboard.urgent.note}
      queries={[tasks]}
    >
      {() => (
        <>
          {urgent.length === 0 ? (
            <p className="muted">{dashboard.urgent.none}</p>
          ) : (
            <Few items={urgent} limit={SHOWN}>
              {(task) => row(task)}
            </Few>
          )}
          <h3 className="group-head">
            <span>
              {dueAll.length > due.length ? dashboard.urgent.alsoDue : dashboard.urgent.dueTitle}
            </span>
            <span>{due.length}</span>
          </h3>
          {due.length === 0 ? (
            <p className="muted">
              {dueAll.length > 0 ? dashboard.urgent.noOtherDue : dashboard.urgent.noneDue}
            </p>
          ) : (
            <Few items={due} limit={SHOWN}>
              {(task) => row(task)}
            </Few>
          )}
        </>
      )}
    </Block>
  );
}
