import { useEffect, useState } from "react";
import { ApiProblem } from "../../api/problem";
import { useAgents, useAssignTask, useUnassignTask } from "../../api/queries";
import type { components } from "../../api/schema";
import { shortId } from "../../lib/format";
import { messages } from "../../messages";
import { Avatar } from "../../ui/Avatar";
import { RejectNote } from "../dashboard/RejectNote";

type Task = components["schemas"]["TaskResponse"];

const { task: words } = messages;
const text = words.assigning;

/** Who carries the task. Only a ready task can be given or taken back; the server decides. */
export function Assignee({ task }: { task: Task }) {
  const agents = useAgents();
  const assign = useAssignTask();
  const unassign = useUnassignTask();
  const [chosen, setChosen] = useState("");
  // The agent the open dialog is about, so that it never removes another one.
  const [asking, setAsking] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [refusal, setRefusal] = useState("");
  const ready = task.status === "ready";
  const removable = ready ? task.assignee : null;

  useEffect(() => {
    if (asking === null || asking === removable) return;
    setAsking(null);
    setRefusal(text.changed);
  }, [asking, removable]);

  async function send(action: () => Promise<unknown>, failed: (message: string) => string) {
    setSending(true);
    setRefusal("");
    try {
      await action();
      setChosen("");
    } catch (error) {
      if (!(error instanceof ApiProblem)) throw error;
      setRefusal(failed(error.message));
    } finally {
      setSending(false);
    }
  }

  function picker() {
    if (!agents.data) return agents.isError ? <span className="muted">{text.unread}</span> : null;
    const workers = agents.data.filter((agent) => agent.kind === "agent");
    if (workers.length === 0) return <span className="muted">{text.noAgents}</span>;
    return (
      <>
        <select
          className="field"
          aria-label={text.field}
          value={chosen}
          onChange={(event) => setChosen(event.target.value)}
        >
          <option value="">{text.choose}</option>
          {workers.map((agent) => (
            <option key={agent.id} value={agent.id}>
              {agent.id}
            </option>
          ))}
        </select>
        <button
          type="button"
          className="btn small"
          disabled={!chosen || sending}
          onClick={() => void send(() => assign(task.id, chosen), text.failed)}
        >
          {text.assign}
        </button>
      </>
    );
  }

  return (
    <div className="assigning">
      <span className="assignee">
        <Avatar id={task.assignee} />
        {task.assignee ?? words.unassigned}
      </span>
      {ready && task.assignee === null && picker()}
      {ready && task.assignee !== null && (
        <button
          type="button"
          className="btn small ghost"
          disabled={sending}
          onClick={() => {
            setRefusal("");
            setAsking(task.assignee);
          }}
        >
          {text.remove}
        </button>
      )}
      {refusal && <p role="alert">{refusal}</p>}
      {asking !== null && asking === removable && (
        <RejectNote
          title={text.removeTitle(asking, shortId(task.id))}
          label={text.removeReason}
          placeholder=""
          confirm={text.removeConfirm}
          onCancel={() => setAsking(null)}
          onConfirm={(reason) => {
            setAsking(null);
            void send(() => unassign(task.id, reason), text.removeFailed);
          }}
        />
      )}
    </div>
  );
}
