import { useState } from "react";
import { ApiProblem } from "../../api/problem";
import { useProjects, useRegisterAgent } from "../../api/queries";
import { messages } from "../../messages";
import { Dialog } from "../../ui/Dialog";
import "../kanban/kanban.css";

type Kind = "agent" | "orchestrator";

// The types migration `0001` seeds; no route lists them.
export const ALL_TYPES = ["bug", "feature", "chore", "research", "personal"] as const;
const MAX_LIMIT = 1000;

const { others, kanban } = messages;
const words = others.registerForm;

function toggle(list: readonly string[], value: string): string[] {
  return list.includes(value) ? list.filter((item) => item !== value) : [...list, value];
}

export function RegisterAgentDialog({ onClose }: { onClose: () => void }) {
  const register = useRegisterAgent();
  const projects = useProjects().data;
  const [id, setId] = useState("");
  const [kind, setKind] = useState<Kind>("agent");
  const [types, setTypes] = useState<string[]>([]);
  const [chosen, setChosen] = useState<string[]>([]);
  const [limit, setLimit] = useState("1");
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState<ApiProblem | null>(null);

  const amount = Number(limit);
  const validLimit =
    limit.trim() !== "" && Number.isInteger(amount) && amount >= 1 && amount <= MAX_LIMIT;
  const ready = id.trim() !== "" && validLimit && !sending;

  async function send() {
    if (!ready) return;
    setSending(true);
    setProblem(null);
    try {
      await register({
        id: id.trim(),
        kind,
        allowed_task_types: types,
        allowed_project_ids: chosen,
        queue_limit: amount,
      });
      onClose();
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
        <label>
          {words.id}
          <input className="field" value={id} onChange={(event) => setId(event.target.value)} />
        </label>
        <label>
          {words.kind}
          <select
            className="field"
            value={kind}
            onChange={(event) => setKind(event.target.value as Kind)}
          >
            {(Object.keys(words.kinds) as Kind[]).map((value) => (
              <option key={value} value={value}>
                {words.kinds[value]}
              </option>
            ))}
          </select>
        </label>
        <fieldset>
          <legend>{words.types}</legend>
          <div className="check-list">
            {ALL_TYPES.map((type) => (
              <label key={type}>
                <input
                  type="checkbox"
                  checked={types.includes(type)}
                  onChange={() => setTypes(toggle(types, type))}
                />
                {kanban.types[type]}
              </label>
            ))}
          </div>
        </fieldset>
        <fieldset>
          <legend>{words.projects}</legend>
          <div className="check-list">
            {projects?.length === 0 && <span className="muted">{words.noProjects}</span>}
            {projects?.map((project) => (
              <label key={project.id}>
                <input
                  type="checkbox"
                  checked={chosen.includes(project.id)}
                  onChange={() => setChosen(toggle(chosen, project.id))}
                />
                {project.title}
              </label>
            ))}
          </div>
        </fieldset>
        <label>
          {words.limit}
          <input
            className="field"
            type="number"
            min={1}
            max={MAX_LIMIT}
            value={limit}
            onChange={(event) => setLimit(event.target.value)}
          />
          <span className="muted">{words.limitHint}</span>
        </label>
        {problem && <p role="alert">{kanban.refused(problem.message, problem.fields)}</p>}
        <div className="dialog-actions">
          <button type="button" className="btn ghost" onClick={onClose}>
            {words.cancel}
          </button>
          <button type="submit" className="btn primary" disabled={!ready}>
            {words.submit}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
