import { type FormEvent, useEffect, useId, useState } from "react";
import { ApiProblem } from "../../api/problem";
import { useSession } from "../../api/session";
import { messages } from "../../messages";
import { Icon } from "../../ui/Icon";
import "./login.css";

const { login: text } = messages;

function messageFor(error: unknown): string {
  if (error instanceof ApiProblem) {
    if (error.code === "invalid_credentials") return text.invalid;
    if (error.code === "network") return messages.problems.network;
    if (error.code === "locked") return text.lockedNoWait;
  }
  return text.failed;
}

/** The whole seconds left until `until`, counting down; 0 once there or with no lock. */
function useSecondsUntil(until: number | null): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (until === null) return;
    setNow(Date.now());
    const tick = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(tick);
  }, [until]);
  return until === null ? 0 : Math.max(0, Math.ceil((until - now) / 1000));
}

export function LoginPage() {
  const { login } = useSession();
  const passwordId = useId();
  const [password, setPassword] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lockedUntil, setLockedUntil] = useState<number | null>(null);
  const wait = useSecondsUntil(lockedUntil);

  // A finished countdown takes its message with it.
  useEffect(() => {
    if (lockedUntil !== null && wait === 0) setLockedUntil(null);
  }, [lockedUntil, wait]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    setError(null);
    setLockedUntil(null);
    try {
      await login(password);
    } catch (failure) {
      if (failure instanceof ApiProblem && failure.code === "locked" && failure.retryAfter) {
        setLockedUntil(Date.now() + failure.retryAfter * 1000);
      } else {
        setError(messageFor(failure));
      }
      setPending(false);
    }
  }

  const locked = wait > 0;
  return (
    <main className="login">
      <form onSubmit={submit} className="login-card surface">
        <div className="login-head">
          <span className="login-tile">
            <Icon name="brand" size={30} stroke={2} />
          </span>
          <h1>{messages.appName}</h1>
          <p>{text.subtitle}</p>
        </div>
        <div className="login-field">
          <label htmlFor={passwordId}>{text.password}</label>
          <input
            id={passwordId}
            className="field"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            required
          />
        </div>
        {locked && (
          // The alert is the part that never changes; the countdown beside it is not re-announced.
          <p className="notice" data-tone="warn">
            <span role="alert">{text.lockedHead}</span> {text.lockedWait(wait)}
          </p>
        )}
        {error && (
          <p role="alert" className="notice">
            {error}
          </p>
        )}
        <button type="submit" className="btn primary login-submit" disabled={pending || locked}>
          {text.submit}
        </button>
        <p className="login-note">{text.onlyHere(window.location.hostname)}</p>
      </form>
    </main>
  );
}
