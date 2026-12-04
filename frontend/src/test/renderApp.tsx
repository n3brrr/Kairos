import { QueryClientProvider } from "@tanstack/react-query";
import { render } from "@testing-library/react";
import { Router } from "wouter";
import { memoryLocation } from "wouter/memory-location";
import { App } from "../App";
import { makeQueryClient } from "../api/queryClient";
import { SessionProvider } from "../api/session";

/** The whole app at an address, with its own query cache and session. */
export function renderApp(path: string) {
  const { hook, searchHook, history } = memoryLocation({ path, record: true });
  const view = render(
    <QueryClientProvider client={makeQueryClient()}>
      <SessionProvider>
        <Router hook={hook} searchHook={searchHook}>
          <App />
        </Router>
      </SessionProvider>
    </QueryClientProvider>,
  );
  return { ...view, history };
}

export const SESSION = { csrf_token: "csrf-1", expires_at: "2030-01-01T00:00:00Z" };
export const NOT_LOGGED = { code: "unauthenticated", message: "Log in." };
