import { useState } from "react";
import { ApiProblem } from "../../api/problem";
import { useAgents, useIssueToken } from "../../api/queries";
import { messages } from "../../messages";
import { Dialog } from "../../ui/Dialog";
import "../kanban/kanban.css";

const { others, kanban } = messages;
const words = others.issueForm;

export function IssueTokenDialog({
  onClose,
  onIssued,
}: {
  onClose: () => void;
  /** The secret goes to the caller's state, never to a cache. */
  onIssued: (issued: { agent: string; secret: string }) => void;
}) {
  const issue = useIssueToken();
  const agents = useAgents().data;
  const [chosen, setChosen] = useState("");
  const [via, setVia] = useState("");
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState<ApiProblem | null>(null);
  const agent = chosen || agents?.[0]?.id;
  const ready = agent !== undefined && !sending;

  async function send() {
    if (!ready || agent === undefined) return;
    setSending(true);
    setProblem(null);
    try {
      const issued = await issue(agent, via.trim() || null);
      onIssued({ agent: issued.agent_id, secret: issued.secret });
    } catch (error) {
      if (!(error instanceof ApiProblem)) throw error;
      setProblem(error);
      setSending(false);
    }
  }

  return (
    <Dialog title={words.title} onClose={onClose}>
      <form
        className="form"
        onSubmit={(event) => {
          event.preventDefault();
          void send();
        }}
      >
        {agents?.length === 0 && <p className="muted">{words.noAgents}</p>}
        <label>
          {words.agent}
          <select
            className="field"
            value={agent ?? ""}
            onChange={(event) => setChosen(event.target.value)}
          >
            {agents?.map((option) => (
              <option key={option.id} value={option.id}>
                {option.id}
              </option>
            ))}
          </select>
        </label>
        <label>
          {words.via}
          <input className="field" value={via} onChange={(event) => setVia(event.target.value)} />
          <span className="muted">{words.viaHint}</span>
        </label>
        {problem && <p role="alert">{kanban.refused(problem.message, problem.fields)}</p>}
        <div className="dialog-actions">
          <button type="button" className="btn ghost" onClick={onClose}>
            {others.registerForm.cancel}
          </button>
          <button type="submit" className="btn primary" disabled={!ready}>
            {words.submit}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
