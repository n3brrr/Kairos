import { useState } from "react";
import type { components } from "../../api/schema";
import { timeAgo } from "../../lib/format";
import { useNow } from "../../lib/useNow";
import { messages } from "../../messages";
import { Id } from "../../ui/chips";
import { RevokeDialog } from "./RevokeDialog";

type Token = components["schemas"]["TokenResponse"];

const { others: words, noValue } = messages;

export function TokenTable({ tokens }: { tokens: readonly Token[] }) {
  const now = useNow();
  const [revoking, setRevoking] = useState<Token | null>(null);
  return (
    <>
      <div className="others-wrap">
        <table className="table others-table">
          <thead>
            <tr>
              {Object.values(words.tokenColumns).map((column) => (
                <th key={column} scope="col">
                  {column}
                </th>
              ))}
              <th scope="col">
                <span className="sr-only">{words.revoke}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {tokens.map((token) => (
              <tr key={token.id} data-revoked={token.revoked_at !== null}>
                <td>
                  <Id value={token.id} />
                </td>
                <td>{token.agent_id}</td>
                <td>{token.via ?? noValue}</td>
                <td>{timeAgo(token.created_at, now)}</td>
                <td>{token.last_used_at ? timeAgo(token.last_used_at, now) : words.never}</td>
                <td>
                  <span className={token.revoked_at ? "st cancelled" : "st done"}>
                    {token.revoked_at ? words.revoked : words.active}
                  </span>
                </td>
                <td>
                  {token.revoked_at === null && (
                    <button
                      type="button"
                      className="btn danger small"
                      aria-label={words.revokeLabel(token.id)}
                      onClick={() => setRevoking(token)}
                    >
                      {words.revoke}
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {revoking && (
        <RevokeDialog
          tokenId={revoking.id}
          agent={revoking.agent_id}
          onClose={() => setRevoking(null)}
        />
      )}
    </>
  );
}
