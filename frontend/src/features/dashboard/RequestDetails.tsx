import { type ReactNode, useId } from "react";
import type { components } from "../../api/schema";
import { shortId } from "../../lib/format";
import { messages } from "../../messages";
import type { Decision } from "./decisions";

type Schemas = components["schemas"];
type Task = Schemas["TaskResponse"];

const words = messages.dashboard.needs.details;

// Everything an agent wrote is shown as it wrote it: never markup, never a link, and no code diff.

function Part({ title, children }: { title: string; children: ReactNode }) {
  const heading = useId();
  return (
    <section className="part" aria-labelledby={heading}>
      <h3 id={heading}>{title}</h3>
      {children}
    </section>
  );
}

const None = () => <p className="muted">{words.none}</p>;

const Text = ({ value }: { value: string | undefined }) =>
  value?.trim() ? <p className="written">{value}</p> : <None />;

function Criteria({ task }: { task: Task | undefined }) {
  return (
    <Part title={words.criteria}>
      {!task?.criteria.length && <None />}
      {task?.criteria.map((criterion) => (
        <div key={criterion.id} className="crit">
          <p className="written">
            <span className="chip kind">
              {criterion.evidence.length > 0 ? words.met : words.notMet}
            </span>{" "}
            {criterion.text}
          </p>
          {criterion.evidence.length === 0 && <p className="muted">{words.noEvidence}</p>}
          {criterion.evidence.map((evidence, at) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: evidence has no id and is only appended.
            <div key={at} className="req-evidence">
              <span className="sub">{words.from(evidence.kind, evidence.added_by)}</span>
              <span className="mono">{evidence.content}</span>
            </div>
          ))}
        </div>
      ))}
    </Part>
  );
}

export function RequestDetails({
  decision,
  project,
  unread = false,
}: {
  decision: Exclude<Decision, { kind: "access" }>;
  /** The task list has not been read: only what the request itself says can be shown. */
  unread?: boolean;
  project?: Schemas["ProjectResponse"];
}) {
  if (decision.kind === "project") {
    const { proposal } = decision;
    const name = proposal.title ?? project?.title ?? shortId(proposal.project_id);
    const area = proposal.area ?? project?.area ?? "";
    return (
      <>
        <Part title={words.wants}>
          <p className="written">
            {proposal.target_status
              ? words.sets(name, proposal.target_status)
              : words.opens(name, area)}
          </p>
          <Text value={proposal.summary} />
        </Part>
        <Part title={words.files}>
          {proposal.files.length === 0 ? (
            <None />
          ) : (
            <div className="req-evidence">
              <span className="mono">{proposal.files.join("\n")}</span>
            </div>
          )}
        </Part>
      </>
    );
  }
  const { task, request, holds } = decision;
  if (unread) {
    return (
      <Part title={decision.kind === "cancellation" ? words.why : words.summary}>
        <Text value={request.reason} />
      </Part>
    );
  }
  const description = (
    <Part title={words.description}>
      <Text value={task?.description} />
    </Part>
  );
  const notes = (
    <Part title={words.notes}>
      <Text value={task?.working_notes} />
    </Part>
  );
  if (decision.kind === "cancellation") {
    return (
      <>
        <Part title={words.why}>
          <Text value={request.reason} />
        </Part>
        <Part title={words.changes}>
          <p className="written">{words.cancels(shortId(request.task_id), holds.length)}</p>
          {holds.length > 0 && (
            <ul>
              {holds.map((held) => (
                <li key={held.id}>
                  <span className="mono" title={held.id}>
                    {shortId(held.id)}
                  </span>{" "}
                  {held.title}
                </li>
              ))}
            </ul>
          )}
        </Part>
        {description}
        <Criteria task={task} />
        {notes}
      </>
    );
  }
  return (
    <>
      <Part title={words.summary}>
        <Text value={task?.delivery_summary || request.reason} />
      </Part>
      <Criteria task={task} />
      {description}
      <Part title={words.subtasks}>
        {!task?.subtasks.length ? (
          <None />
        ) : (
          <ul>
            {task.subtasks.map((subtask) => (
              <li key={subtask.id}>
                {subtask.title}{" "}
                <span className="muted">· {words.subtaskStatus[subtask.status]}</span>
              </li>
            ))}
          </ul>
        )}
      </Part>
      {notes}
    </>
  );
}
