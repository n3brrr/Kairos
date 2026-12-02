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

// `fetch` is looked up on every call (not captured once) so tests can replace it, and the base
// is the page's own origin so the same code runs in the browser and under jsdom.
export const api = createClient<paths>({
  baseUrl: globalThis.location?.origin ?? "",
  fetch: (request) => globalThis.fetch(request),
});
api.use(middleware);
