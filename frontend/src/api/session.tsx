import { useQueryClient } from "@tanstack/react-query";
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { api, onUnauthenticated, setCsrfToken } from "./client";
import { ApiProblem, unwrap } from "./problem";

export type SessionStatus = "loading" | "anonymous" | "authenticated";

export type Session = {
  status: SessionStatus;
  login(password: string): Promise<void>;
  /** Resolves once the server ended the session (or it had already ended); otherwise throws. */
  logout(): Promise<void>;
};

const SessionContext = createContext<Session | null>(null);

/** Needs a `QueryClientProvider` above it: ending the session empties the query cache. */
export function SessionProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<SessionStatus>("loading");
  const queryClient = useQueryClient();

  // Nothing of the old session may show after the next login: forget the token and every query.
  const forget = useCallback(() => {
    setCsrfToken(null);
    queryClient.clear();
    setStatus("anonymous");
  }, [queryClient]);

  useEffect(() => {
    onUnauthenticated(forget);
    let alive = true;
    unwrap(api.GET("/api/session"))
      .then((session) => {
        if (!alive) return;
        setCsrfToken(session.csrf_token);
        setStatus("authenticated");
      })
      .catch(() => {
        // Not logged in, or the server cannot say: show the login form, which reports the reason on submit.
        if (alive) forget();
      });
    return () => {
      alive = false;
      onUnauthenticated(null);
    };
  }, [forget]);

  const login = useCallback(async (password: string) => {
    const session = await unwrap(api.POST("/api/session", { body: { password } }));
    setCsrfToken(session.csrf_token);
    setStatus("authenticated");
  }, []);

  const logout = useCallback(async () => {
    try {
      await unwrap(api.DELETE("/api/session"));
    } catch (failure) {
      // A `401` means the session had already ended. Any other failure leaves the cookie alive,
      // so the owner stays in and is told: a reload would otherwise log them straight back in.
      if (!(failure instanceof ApiProblem && failure.status === 401)) throw failure;
    }
    forget();
  }, [forget]);

  const value = useMemo(() => ({ status, login, logout }), [status, login, logout]);
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): Session {
  const session = useContext(SessionContext);
  if (!session) throw new Error("useSession needs a SessionProvider");
  return session;
}
