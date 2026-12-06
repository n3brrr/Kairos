import { useState } from "react";
import { messages } from "../../messages";

const words = messages.others.secret;

/**
 * The secret, once. It lives in this component's state and nowhere else: not in the query cache,
 * not in storage, not in the address. Closing it drops it for good.
 */
export function SecretPanel({
  agent,
  secret,
  onDone,
}: {
  agent: string;
  secret: string;
  onDone: () => void;
}) {
  const [copy, setCopy] = useState<"idle" | "copied" | "failed">("idle");

  async function copyIt() {
    try {
      await navigator.clipboard.writeText(secret);
      setCopy("copied");
    } catch {
      setCopy("failed");
    }
  }

  return (
    <section className="panel surface secret-panel" role="dialog" aria-label={words.label}>
      <div className="secret-row">
        <div>
          <strong>{words.title(agent)}</strong>
          <p className="muted">{words.warning}</p>
        </div>
        <button type="button" className="btn ghost" onClick={onDone}>
          {words.done}
        </button>
      </div>
      <div className="secret-row">
        <code className="mono">{secret}</code>
        <button type="button" className="btn" onClick={() => void copyIt()}>
          {copy === "copied" ? words.copied : words.copy}
        </button>
      </div>
      {copy === "failed" && <p role="alert">{words.copyFailed}</p>}
      <p className="muted">{words.hint}</p>
    </section>
  );
}
