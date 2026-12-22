import { Link } from "wouter";
import { criteriaMet } from "../../api/derive";
import type { components } from "../../api/schema";
import type { Sort, SortKey } from "../../lib/boardView";
import { formatDay } from "../../lib/format";
import { taskPath } from "../../lib/paths";
import { messages } from "../../messages";
import { Avatar } from "../../ui/Avatar";
import { Id, PriorityChip, StatusChip } from "../../ui/chips";

type Task = components["schemas"]["TaskResponse"];

const { kanban, noValue } = messages;

const COLUMNS: readonly SortKey[] = [
  "id",
  "title",
  "status",
  "priority",
  "assignee",
  "criteria",
  "labels",
  "due",
];

const None = () => <span className="cell-none">{noValue}</span>;

export function TableView({
  tasks,
  sort,
  onSort,
}: {
  tasks: readonly Task[];
  sort: Sort;
  onSort: (sort: Sort) => void;
}) {
  const direction = (key: SortKey) => {
    if (sort.key !== key) return undefined;
    return sort.desc ? "descending" : "ascending";
  };
  return (
    <div className="panel surface">
      <div className="table-wrap">
        <table className="table task-table" aria-label={kanban.table.label}>
          <thead>
            <tr>
              {COLUMNS.map((key) => (
                <th key={key} scope="col" aria-sort={direction(key)}>
                  <button
                    type="button"
                    onClick={() => onSort({ key, desc: sort.key === key && !sort.desc })}
                  >
                    {kanban.table.columns[key as keyof typeof kanban.table.columns]}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {tasks.map((task) => {
              const { met, total } = criteriaMet(task);
              return (
                <tr key={task.id}>
                  <td>
                    <Id value={task.id} />
                  </td>
                  <td className="cell-title">
                    <Link href={taskPath(task)} title={task.title}>
                      {task.title}
                    </Link>
                  </td>
                  <td>
                    <StatusChip status={task.status} />
                  </td>
                  <td>
                    <PriorityChip priority={task.priority} />
                  </td>
                  <td>
                    <span className="assignee">
                      <Avatar id={task.assignee} />
                      {task.assignee ?? kanban.unassigned}
                    </span>
                  </td>
                  <td className="cell-figure">{total > 0 ? `${met}/${total}` : <None />}</td>
                  <td>
                    {task.labels.length > 0 ? (
                      <ul className="card-labels">
                        {task.labels.map((label) => (
                          <li key={label} title={label}>
                            {label}
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <None />
                    )}
                  </td>
                  <td className="cell-figure">
                    {task.due_date ? formatDay(task.due_date) : <None />}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
