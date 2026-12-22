import type { components } from "../../api/schema";
import { messages } from "../../messages";
import { Panel } from "../../ui/Panel";

type Task = components["schemas"]["TaskResponse"];

const { task: words } = messages;

export function Subtasks({ task }: { task: Task }) {
  return (
    <Panel title={words.subtasks}>
      {task.subtasks.length === 0 ? (
        <p className="muted">{words.noSubtasks}</p>
      ) : (
        <ul className="rows">
          {task.subtasks.map((subtask) => (
            <li key={subtask.id}>
              <div className="line spread">
                <span className="wrap">{subtask.title}</span>
                <span className={`st ${subtask.status}`}>
                  {words.subtaskStatuses[subtask.status]}
                </span>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
