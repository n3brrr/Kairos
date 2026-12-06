import type { ReactNode } from "react";
import { Link } from "wouter";
import { type TaskChanges, useUpdateTask } from "../../api/queries";
import type { components } from "../../api/schema";
import { formatDay, shortId } from "../../lib/format";
import { projectPath, taskPath } from "../../lib/paths";
import { messages } from "../../messages";
import { Avatar } from "../../ui/Avatar";
import { Id, PriorityChip, StatusChip } from "../../ui/chips";
import { Icon, type IconName } from "../../ui/Icon";
import { EditableField } from "./EditableField";

type Task = components["schemas"]["TaskResponse"];
type Epic = components["schemas"]["EpicResponse"];
type Priority = components["schemas"]["Priority"];

const { task: words } = messages;
const PRIORITIES: readonly Priority[] = ["P0", "P1", "P2", "P3"];

function Row({ icon, name, children }: { icon: IconName; name: string; children: ReactNode }) {
  return (
    <div className="prop">
      <span className="key" data-name={name}>
        <Icon name={icon} size={14} stroke={2} />
        {name}
      </span>
      <div className="prop-value">{children}</div>
    </div>
  );
}

/** Tasks as links; an id the list does not have (another project's, or gone) stays plain. */
function TaskLinks({
  tasks,
  unknown = [],
}: {
  tasks: readonly Task[];
  unknown?: readonly string[];
}) {
  if (tasks.length === 0 && unknown.length === 0)
    return <span className="muted">{words.none}</span>;
  return (
    <ul className="task-links">
      {unknown.map((id) => (
        <li key={id}>
          <Id value={id} />
        </li>
      ))}
      {tasks.map((other) => (
        <li key={other.id}>
          <Link href={taskPath(other)} title={other.title}>
            <span className="mono sub">{shortId(other.id)}</span>
            <span className="truncate">{other.title}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

type Dates = { start: string; due: string };

export function Properties({
  task,
  all,
  epics,
}: {
  task: Task;
  all: readonly Task[];
  epics: readonly Epic[];
}) {
  const update = useUpdateTask();
  const epic = task.parent_id === null ? undefined : epics.find((e) => e.id === task.parent_id);
  const blocks = all.filter((other) => other.blocked_by.includes(task.id));
  const byId = new Map(all.map((other) => [other.id, other]));
  const known = task.blocked_by.flatMap((id) => byId.get(id) ?? []);
  const dates = [
    task.start_date && words.started(formatDay(task.start_date)),
    task.due_date && words.due(formatDay(task.due_date)),
  ].filter(Boolean);

  return (
    <section aria-label={words.properties} className="props">
      <Row icon="dashboard" name={words.keys.status}>
        <StatusChip status={task.status} />
      </Row>
      <Row icon="alert" name={words.keys.priority}>
        <EditableField<Priority>
          label={words.keys.priority}
          initial={task.priority}
          read={<PriorityChip priority={task.priority} />}
          edit={(draft, change, id) => (
            <select
              id={id}
              className="field"
              aria-label={words.keys.priority}
              value={draft}
              onChange={(event) => change(event.target.value as Priority)}
            >
              {PRIORITIES.map((priority) => (
                <option key={priority} value={priority}>
                  {priority}
                </option>
              ))}
            </select>
          )}
          save={async (draft, opened) => {
            if (draft !== opened) await update(task.id, { priority: draft });
          }}
        />
      </Row>
      <Row icon="person" name={words.keys.assignee}>
        <span className="assignee">
          <Avatar id={task.assignee} />
          {task.assignee ?? words.unassigned}
        </span>
      </Row>
      <Row icon="folder" name={words.keys.epic}>
        {task.parent_id === null ? (
          <span className="muted">{words.none}</span>
        ) : (
          <Link
            href={`${projectPath(task.project_id)}?epic=${encodeURIComponent(task.parent_id)}`}
            title={epic?.title ?? task.parent_id}
          >
            {epic?.title ?? shortId(task.parent_id)}
          </Link>
        )}
      </Row>
      <Row icon="list" name={words.keys.labels}>
        <EditableField<string>
          label={words.keys.labels}
          initial={task.labels.join(", ")}
          read={
            task.labels.length === 0 ? (
              <span className="muted">{words.none}</span>
            ) : (
              <ul className="labels">
                {task.labels.map((label) => (
                  <li key={label} className="chip">
                    {label}
                  </li>
                ))}
              </ul>
            )
          }
          edit={(draft, change, id) => (
            <input
              id={id}
              className="field"
              aria-label={words.keys.labels}
              placeholder={words.labelsHint}
              value={draft}
              onChange={(event) => change(event.target.value)}
            />
          )}
          save={async (draft, opened) => {
            const labels = draft
              .split(",")
              .map((label) => label.trim())
              .filter(Boolean);
            const before = opened
              .split(",")
              .map((label) => label.trim())
              .filter(Boolean);
            if (labels.join("|") !== before.join("|")) await update(task.id, { labels });
          }}
        />
      </Row>
      <Row icon="kanban" name={words.keys.dates}>
        <EditableField<Dates>
          label={words.keys.dates}
          initial={{ start: task.start_date ?? "", due: task.due_date ?? "" }}
          read={
            dates.length === 0 ? (
              <span className="muted">{words.noDates}</span>
            ) : (
              <span>{dates.join(" · ")}</span>
            )
          }
          edit={(draft, change) => (
            <span className="dates-edit">
              <label>
                {words.startField}
                <input
                  type="date"
                  className="field"
                  value={draft.start}
                  onChange={(event) => change({ ...draft, start: event.target.value })}
                />
              </label>
              <label>
                {words.dueField}
                <input
                  type="date"
                  className="field"
                  value={draft.due}
                  onChange={(event) => change({ ...draft, due: event.target.value })}
                />
              </label>
            </span>
          )}
          save={async (draft, opened) => {
            // Only what changed is sent; an emptied date is `null`, which clears it.
            const changes: TaskChanges = {};
            if (draft.start !== opened.start) changes.start_date = draft.start || null;
            if (draft.due !== opened.due) changes.due_date = draft.due || null;
            if (Object.keys(changes).length > 0) await update(task.id, changes);
          }}
        />
      </Row>
      <Row icon="link" name={words.keys.blocks}>
        <TaskLinks tasks={blocks} />
      </Row>
      <Row icon="lock" name={words.keys.blockedBy}>
        <TaskLinks tasks={known} unknown={task.blocked_by.filter((id) => !byId.has(id))} />
      </Row>
    </section>
  );
}
