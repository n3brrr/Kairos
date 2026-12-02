import createClient, { type Middleware } from "openapi-fetch";
import type { paths } from "./schema";

/** The CSRF token lives in memory only: never in storage, never in the URL. */
let csrfToken: string | null = null;
let unauthenticatedHandler: (() => void) | null = null;

export function setCsrfToken(token: string | null): void {
  csrfToken = token;
}

/** The session registers here to be told about any `401`. Pass `null` to unregister. */
export function onUnauthenticated(handler: (() => void) | null): void {
  unauthenticatedHandler = handler;
}

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

const middleware: Middleware = {
  onRequest({ request }) {
    if (csrfToken !== null && !SAFE_METHODS.has(request.method)) {
      request.headers.set("X-CSRF-Token", csrfToken);
    }
    return request;
  },
  onResponse({ response }) {
    if (response.status === 401) unauthenticatedHandler?.();
    return response;
  },
};

/** A string field of a JSON body, or `null` when the body is not JSON or lacks it. */
async function fieldOf(response: Response, name: string): Promise<string | null> {
  const body: unknown = await response
    .clone()
    .json()
    .catch(() => null);
  if (typeof body !== "object" || body === null) return null;
  const value: unknown = (body as Record<string, unknown>)[name];
  return typeof value === "string" ? value : null;
}

/**
 * Sends the request; a write refused only for its CSRF token is retried once with a fresh token.
 *
 * The token belongs to the session in the cookie, so it goes stale when another tab logs in again
 * (the shared cookie changes). The guard refuses before anything runs, so one retry is safe. If
 * the session itself has ended, the `401` of the refresh is the answer (the session hears of it).
 */
async function send(request: Request): Promise<Response> {
  const retry = SAFE_METHODS.has(request.method) ? null : request.clone();
  const response = await globalThis.fetch(request);
  if (retry === null || response.status !== 403) return response;
  if ((await fieldOf(response, "code")) !== "bad_csrf_token") return response;
  const refresh = await globalThis.fetch(new Request(new URL("/api/session", request.url)));
  if (refresh.status === 401) return refresh;
  const fresh = refresh.ok ? await fieldOf(refresh, "csrf_token") : null;
  if (fresh === null) return response;
  csrfToken = fresh;
  retry.headers.set("X-CSRF-Token", fresh);
  return globalThis.fetch(retry);
}

// `fetch` is looked up on every call (not captured once) so tests can replace it, and the base
// is the page's own origin so the same code runs in the browser and under jsdom.
export const api = createClient<paths>({
  baseUrl: globalThis.location?.origin ?? "",
  fetch: send,
});
api.use(middleware);
