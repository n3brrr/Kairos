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
    <section className="panel surface block" aria-label={words.label}>
      <div className="block-head">
        <h2>{words.title(agent)}</h2>
        <button type="button" className="btn ghost" onClick={onDone}>
          {words.done}
        </button>
      </div>
      <p className="secret-warning">{words.warning}</p>
      <div className="secret-row">
        <code className="mono">{secret}</code>
        <button type="button" className="btn primary" onClick={() => void copyIt()}>
          {copy === "copied" ? words.copied : words.copy}
        </button>
      </div>
      {copy === "failed" && <p role="alert">{words.copyFailed}</p>}
      <p className="muted">{words.hint}</p>
    </section>
  );
}
