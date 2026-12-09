import { useRef, useState } from "react";
import { ApiProblem } from "../../api/problem";
import { useApprovals, useRefreshDecided, useResolveApproval } from "../../api/queries";
import type { components } from "../../api/schema";
import { shortId, timeAgo } from "../../lib/format";
import { useNow } from "../../lib/useNow";
import { messages } from "../../messages";
import { Icon } from "../../ui/Icon";
import { ConfirmCancel } from "../dashboard/ConfirmCancel";
import { RejectNote } from "../dashboard/RejectNote";
import { useSettleState } from "../dashboard/useSettle";

type Task = components["schemas"]["TaskResponse"];

const { task: words } = messages;
const act = messages.dashboard.needs.act;
const OPEN = new Set(["done", "cancelled"]);

/** The owner's decision on what an agent asked for, at the top of the task it is about. */
export function RequestBanner({ task, all }: { task: Task; all: readonly Task[] }) {
  const request = useApprovals().data?.find(
    (candidate) => candidate.task_id === task.id && candidate.state === "pending",
  );
  const resolve = useResolveApproval();
  const refresh = useRefreshDecided();
  const now = useNow();
  // The second click of a double click comes before the screen has moved on: it decides nothing.
  const settle = useSettleState();
  // Read at the click: a second one comes before any render.
  const sending = useRef(false);
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState<"reject" | "cancel" | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [said, setSaid] = useState<string | null>(null);

  async function decide(approve: boolean, note?: string) {
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    setProblem(null);
    setSaid(null);
    try {
      await settle.hold(() =>
        resolve(task.id, note === undefined ? { approve } : { approve, note }),
      );
      setSaid((approve ? act.approved : act.rejected)(shortId(task.id)));
    } catch (failure) {
      if (!(failure instanceof ApiProblem)) throw failure;
      const gates = failure.gates.map((gate) => ` ${gate.message}`).join("");
      setProblem((approve ? act.notApproved : act.notRejected)(`${failure.message}${gates}`));
    } finally {
      await refresh();
      sending.current = false;
      setBusy(false);
    }
  }

  if (!request) {
    return said ? (
      <p role="status" className="request-said surface">
        {words.decided(said)}
      </p>
    ) : null;
  }

  const cancellation = request.kind === "cancellation";
  const holds = all.filter(
    (other) => other.blocked_by.includes(task.id) && !OPEN.has(other.status),
  );
  return (
    <section className="request surface banner" aria-label={words.request} data-kind={request.kind}>
      <span className="request-icon">
        <Icon name={cancellation ? "cross" : "check"} size={16} stroke={2} />
      </span>
      <div className="request-text">
        <strong>
          {(cancellation ? words.cancellationAsk : words.deliveryAsk)(request.requested_by)}
        </strong>
        <span>
          {request.reason && `${words.quote(request.reason)}`}
          {request.reason && request.requested_at && " · "}
          {request.requested_at && timeAgo(request.requested_at, now)}
        </span>
        {problem && <span role="alert">{problem}</span>}
      </div>
      <div className="request-actions">
        <button
          type="button"
          className="btn"
          aria-disabled={busy || undefined}
          onClick={() => !busy && settle.settled() && setAsking("reject")}
        >
          {cancellation ? words.reject : words.requestChanges}
        </button>
        <button
          type="button"
          className="btn primary"
          aria-disabled={busy || undefined}
          onClick={() => {
            if (busy || !settle.settled()) return;
            if (cancellation) setAsking("cancel");
            else void decide(true);
          }}
        >
          {cancellation ? words.approveCancel : words.approve}
        </button>
      </div>
      {asking === "reject" && (
        <RejectNote
          title={
            cancellation
              ? act.rejectTitle.cancellation(shortId(task.id))
              : words.changesTitle(shortId(task.id))
          }
          confirm={cancellation ? act.reject : words.changesConfirm}
          onCancel={() => setAsking(null)}
          onConfirm={(note) => {
            setAsking(null);
            settle.unsettle();
            void decide(false, note);
          }}
        />
      )}
      {asking === "cancel" && (
        <ConfirmCancel
          id={task.id}
          title={task.title}
          holds={holds}
          onClose={() => setAsking(null)}
          onConfirm={() => {
            setAsking(null);
            settle.unsettle();
            void decide(true);
          }}
        />
      )}
    </section>
  );
}
