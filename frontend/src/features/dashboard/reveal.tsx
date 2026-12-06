import { createContext, useContext } from "react";
import { useApprovals } from "../../api/queries";
import { messages } from "../../messages";

/** Where a side card sends the reader: to the request a task waits on. */
export const RevealContext = createContext<(taskId: string) => void>(() => {});

export type Target = { taskId: string; n: number };

export const requestAnchor = (taskId: string) => `req-${taskId}`;

/** Marks a task that has a request under "Needs you", and goes there. */
export function NeedsYouLink({ taskId }: { taskId: string }) {
  const approvals = useApprovals();
  const reveal = useContext(RevealContext);
  if (!approvals.data?.some((request) => request.task_id === taskId)) return null;
  return (
    <a
      className="chip need"
      href={`#${requestAnchor(taskId)}`}
      onClick={(event) => {
        // The list may have to be opened first: an anchor alone would find nothing.
        event.preventDefault();
        reveal(taskId);
      }}
    >
      {messages.dashboard.needs.jump}
      <span aria-hidden="true"> ↑</span>
    </a>
  );
}
