import type { ApiProblem } from "../../api/problem";
import type { components } from "../../api/schema";
import { shortId } from "../../lib/format";
import { messages } from "../../messages";
import { Icon } from "../../ui/Icon";

type Status = components["schemas"]["Status"];

const { kanban } = messages;

/** Why a card came back, at the foot of the board, and what the owner may still do. */
export function RefusalBar({
  taskId,
  status,
  problem,
  onOverride,
  onDismiss,
}: {
  taskId: string;
  /** Where the card is now. */
  status: Status;
  problem: ApiProblem;
  /** Absent when the move cannot be forced. */
  onOverride?: () => void;
  onDismiss: () => void;
}) {
  return (
    <div role="alert" className="refusal surface">
      <span className="refusal-icon">
        <Icon name="alert" size={16} stroke={2.2} />
      </span>
      <div className="refusal-text">
        <strong>{kanban.wentBack(shortId(taskId), status)}</strong>
        <span>{problem.code === "stale" ? kanban.changedMeanwhile : problem.message}</span>
        {problem.gates.map((gate) => (
          <span key={gate.code} className="mono refusal-gate">
            {kanban.gate(gate.code)}
          </span>
        ))}
      </div>
      <div className="refusal-actions">
        {onOverride && (
          <button type="button" className="btn small" onClick={onOverride}>
            {kanban.moveAnyway}
          </button>
        )}
        <button type="button" className="btn small ghost" onClick={onDismiss}>
          {kanban.dismiss}
        </button>
      </div>
    </div>
  );
}
