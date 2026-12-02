import { type FormEvent, useState } from "react";
import { ApiProblem } from "../../api/problem";
import { useSession } from "../../api/session";
import { messages } from "../../messages";

function messageFor(error: unknown): string {
  if (error instanceof ApiProblem) {
    if (error.code === "invalid_credentials") return messages.login.invalid;
    if (error.code === "network") return messages.problems.network;
    if (error.code === "locked") {
      return error.retryAfter === null
        ? messages.login.lockedNoWait
        : messages.login.locked(error.retryAfter);
    }
  }
  return messages.login.failed;
}

export function LoginPage() {
  const { login } = useSession();
  const [password, setPassword] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    setError(null);
    try {
      await login(password);
    } catch (failure) {
      setError(messageFor(failure));
      setPending(false);
    }
  }

  return (
    <main className="login">
      <form onSubmit={submit} className="login-form">
        <h1>{messages.appName}</h1>
        <label>
          {messages.login.password}
          <input
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            required
          />
        </label>
        {error && <p role="alert">{error}</p>}
        <button type="submit" disabled={pending}>
          {messages.login.submit}
        </button>
      </form>
    </main>
  );
}
