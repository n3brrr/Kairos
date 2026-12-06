import { useState } from "react";
import { ApiProblem } from "../../api/problem";
import { useRevokeToken } from "../../api/queries";
import { messages } from "../../messages";
import { Dialog } from "../../ui/Dialog";

const { others } = messages;

/** A revoked token is refused on its next request, so the owner confirms first. */
export function RevokeDialog({
  tokenId,
  agent,
  onClose,
}: {
  tokenId: string;
  agent: string;
  onClose: () => void;
}) {
  const revoke = useRevokeToken();
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState<ApiProblem | null>(null);

  async function send() {
    if (sending) return;
    setSending(true);
    setProblem(null);
    try {
      await revoke(tokenId);
      onClose();
    } catch (error) {
      if (!(error instanceof ApiProblem)) throw error;
      setProblem(error);
      setSending(false);
    }
  }

  return (
    <Dialog title={others.revokeTitle(tokenId)} onClose={onClose}>
      <p>{others.revokeBody(agent)}</p>
      {problem && <p role="alert">{problem.message}</p>}
      <div className="dialog-actions">
        <button type="button" className="btn ghost" onClick={onClose}>
          {others.keep}
        </button>
        <button
          type="button"
          className="btn primary"
          disabled={sending}
          onClick={() => void send()}
        >
          {others.revoke}
        </button>
      </div>
    </Dialog>
  );
}
