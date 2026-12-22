import {
  type FormEvent,
  type KeyboardEvent,
  useEffect,
  useId,
  useReducer,
  useRef,
  useState,
} from "react";
import { ApiProblem } from "../../api/problem";
import { useSession } from "../../api/session";
import { messages } from "../../messages";
import { Ribbon } from "../../ui/dots/Ribbon";
import { Sphere } from "../../ui/dots/Sphere";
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
  // The tick only asks for a new render: the clock is read there, so no frame shows an old "now".
  const [, tick] = useReducer((count: number) => count + 1, 0);
  useEffect(() => {
    if (until === null) return;
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [until]);
  return until === null ? 0 : Math.max(0, Math.ceil((until - Date.now()) / 1000));
}

export function LoginPage() {
  const { login } = useSession();
  const passwordId = useId();
  const field = useRef<HTMLInputElement>(null);
  const [caps, setCaps] = useState(false);
  const [shaking, setShaking] = useState(false);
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
    setShaking(false);
    setLockedUntil(null);
    try {
      await login(password);
    } catch (failure) {
      if (failure instanceof ApiProblem && failure.code === "locked" && failure.retryAfter) {
        setLockedUntil(Date.now() + failure.retryAfter * 1000);
      } else {
        setError(messageFor(failure));
        setShaking(true);
      }
      setPending(false);
      field.current?.focus();
    }
  }

  // The keyboard says whether Caps Lock is on with every key; there is no event for the toggle.
  const watchCaps = (event: KeyboardEvent) => setCaps(event.getModifierState("CapsLock"));

  const locked = wait > 0;
  return (
    <main className="login">
      <form
        onSubmit={submit}
        className={shaking ? "login-card surface shake" : "login-card surface"}
      >
        <div className="login-head">
          <span className="login-tile">
            <Sphere />
          </span>
          <h1>{messages.appName}</h1>
          <Ribbon />
          <p>{text.subtitle}</p>
        </div>
        <div className="login-field">
          <label htmlFor={passwordId}>{text.password}</label>
          <input
            id={passwordId}
            ref={field}
            onKeyDown={watchCaps}
            onKeyUp={watchCaps}
            className="field"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            required
          />
        </div>
        {caps && (
          <p role="status" className="hint caps">
            {text.capsLock}
          </p>
        )}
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
