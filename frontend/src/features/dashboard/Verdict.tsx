import type { ReactNode } from "react";
import { messages } from "../../messages";

const words = messages.dashboard.needs.act;

export type VerdictState = {
  /** Why the last decision did not happen. */
  failure?: string | undefined;
  /** The request is no longer there: only the message is left to read. */
  gone: boolean;
  onDismiss: () => void;
};

/** The buttons of an item and, when the server said no, why. */
export function Verdict({
  failure,
  gone,
  onDismiss,
  children,
}: VerdictState & { children: ReactNode }) {
  return (
    <>
      {failure && (
        <p className="req-failure" role="alert">
          {failure}
        </p>
      )}
      <div className="req-actions">
        {gone ? (
          <button type="button" className="btn small ghost" onClick={onDismiss}>
            {words.dismiss}
          </button>
        ) : (
          children
        )}
      </div>
    </>
  );
}
