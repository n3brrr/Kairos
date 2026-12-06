import { criteriaMet } from "../../api/derive";
import type { components } from "../../api/schema";
import { messages } from "../../messages";
import { Icon, type IconName } from "../../ui/Icon";

type Task = components["schemas"]["TaskResponse"];
type Evidence = components["schemas"]["EvidenceResponse"];

const { task: words } = messages;

const ICONS: Record<string, IconName> = {
  text: "text",
  link: "link",
  command_output: "terminal",
};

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
  const icon = ICONS[evidence.kind] ?? "text";
  return (
    <span
      className="evidence"
      title={words.evidenceBy(kindLabel(evidence.kind), evidence.added_by)}
    >
      <Icon name={icon} size={12} stroke={2} />
      <span className="sr-only">{kindLabel(evidence.kind)}: </span>
      {evidence.kind === "link" && isWebAddress(evidence.content) ? (
        <a
          className="evidence-link"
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
    </span>
  );
}

export function Criteria({ task }: { task: Task }) {
  const { met, total } = criteriaMet(task);
  return (
    <section aria-label={words.criteria} className="task-section">
      <div className="section-head">
        <h2>{words.criteria}</h2>
        {total > 0 && (
          <span className="criteria-count" data-complete={met === total}>
            {words.criteriaMet(met, total)}
          </span>
        )}
      </div>
      {total === 0 ? (
        <p className="muted">{words.noCriteria}</p>
      ) : (
        <ul className="criteria">
          {task.criteria.map((criterion) => {
            const proven = criterion.evidence.length > 0;
            return (
              <li key={criterion.id} className="criterion" data-met={proven}>
                <span className="tick" role="img" aria-label={proven ? words.met : words.notMet}>
                  {proven && <Icon name="check" size={12} stroke={3} />}
                </span>
                <div className="criterion-body">
                  <span>{criterion.text}</span>
                  {proven ? (
                    criterion.evidence.map((evidence, index) => (
                      // biome-ignore lint/suspicious/noArrayIndexKey: evidence only ever grows.
                      <EvidenceLine key={index} evidence={evidence} />
                    ))
                  ) : (
                    <span className="muted small">{words.noEvidence}</span>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
