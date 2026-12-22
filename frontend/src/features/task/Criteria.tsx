import { criteriaMet } from "../../api/derive";
import type { components } from "../../api/schema";
import { messages } from "../../messages";
import { Meter } from "../../ui/Meter";
import { Panel } from "../../ui/Panel";

type Task = components["schemas"]["TaskResponse"];
type Evidence = components["schemas"]["EvidenceResponse"];

const { task: words } = messages;

const kindLabel = (kind: string): string =>
  Object.hasOwn(words.evidenceKinds, kind)
    ? words.evidenceKinds[kind as keyof typeof words.evidenceKinds]
    : kind;

/** Text an agent wrote: a link only when it is plainly `http:` or `https:`, never markup. */
function isWebAddress(text: string): boolean {
  try {
    const { protocol } = new URL(text);
    return protocol === "http:" || protocol === "https:";
  } catch {
    return false;
  }
}

function EvidenceLine({ evidence }: { evidence: Evidence }) {
  return (
    <div className="req-evidence">
      <span className="sub">{words.evidenceBy(kindLabel(evidence.kind), evidence.added_by)}</span>
      {evidence.kind === "link" && isWebAddress(evidence.content) ? (
        <a
          className="mono evidence-link"
          href={evidence.content}
          target="_blank"
          rel="noreferrer noopener"
        >
          {evidence.content}
        </a>
      ) : evidence.kind === "command_output" ? (
        <pre className="mono output">{evidence.content}</pre>
      ) : (
        <span className="mono prose">{evidence.content}</span>
      )}
    </div>
  );
}

export function Criteria({ task }: { task: Task }) {
  const { met, total } = criteriaMet(task);
  return (
    <Panel
      title={words.criteria}
      note={
        total > 0 && (
          <span className="criteria-count">
            <Meter done={met} total={total} label={words.criteriaMet(met, total)} />
            {words.criteriaMet(met, total)}
          </span>
        )
      }
    >
      {total === 0 ? (
        <p className="muted">{words.noCriteria}</p>
      ) : (
        <ul className="rows">
          {task.criteria.map((criterion) => {
            const proven = criterion.evidence.length > 0;
            return (
              <li key={criterion.id}>
                <div className="line">
                  <span
                    className={proven ? "sd done" : "sd"}
                    role="img"
                    aria-label={proven ? words.met : words.notMet}
                  />
                  <span className="wrap">{criterion.text}</span>
                </div>
                {proven ? (
                  criterion.evidence.map((evidence, index) => (
                    // biome-ignore lint/suspicious/noArrayIndexKey: evidence only ever grows.
                    <EvidenceLine key={index} evidence={evidence} />
                  ))
                ) : (
                  <p className="sub">{words.noEvidence}</p>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}
