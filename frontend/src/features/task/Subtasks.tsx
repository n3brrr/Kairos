import type { components } from "../../api/schema";
import { messages } from "../../messages";

type Task = components["schemas"]["TaskResponse"];

const { task: words } = messages;

export function Subtasks({ task }: { task: Task }) {
  return (
    <section aria-label={words.subtasks} className="task-section">
      <div className="section-head">
        <h2>{words.subtasks}</h2>
      </div>
      {task.subtasks.length === 0 ? (
        <p className="muted">{words.noSubtasks}</p>
      ) : (
        <ul className="subtasks">
          {task.subtasks.map((subtask) => (
            <li key={subtask.id} className="subtask" data-status={subtask.status}>
              <span className="subtask-dot" aria-hidden="true" />
              <span className="subtask-title">{subtask.title}</span>
              <span className="chip">{words.subtaskStatuses[subtask.status]}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
