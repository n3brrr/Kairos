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
import { unwrap } from "./problem";

export type SessionStatus = "loading" | "anonymous" | "authenticated";

export type Session = {
  status: SessionStatus;
  login(password: string): Promise<void>;
  logout(): Promise<void>;
};

const SessionContext = createContext<Session | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<SessionStatus>("loading");

  const forget = useCallback(() => {
    setCsrfToken(null);
    setStatus("anonymous");
  }, []);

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
    } finally {
      forget();
    }
  }, [forget]);

  const value = useMemo(() => ({ status, login, logout }), [status, login, logout]);
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): Session {
  const session = useContext(SessionContext);
  if (!session) throw new Error("useSession needs a SessionProvider");
  return session;
}
