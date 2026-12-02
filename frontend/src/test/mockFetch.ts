/**
 * A fake `fetch` for tests: routes are keyed `"METHOD /path"` (the query string is ignored).
 * A route may answer later: return a promise to hold the reply until the test releases it.
 */

export type Reply = {
  status?: number;
  json?: unknown;
  text?: string;
  headers?: Record<string, string>;
};
type Route = Reply | Promise<Reply> | ((request: Request) => Reply | Promise<Reply>);

export type FetchMock = { calls: Request[]; restore(): void };

let active: { spy: { mockRestore(): void }; unmatched: string[] } | null = null;

export function mockFetch(routes: Record<string, Route>): FetchMock {
  active?.spy.mockRestore();
  const calls: Request[] = [];
  const unmatched: string[] = [];
  const spy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const request = input instanceof Request ? input : new Request(input, init);
    calls.push(request.clone());
    const key = `${request.method} ${new URL(request.url).pathname}`;
    const route = routes[key];
    if (!route) {
      unmatched.push(key);
      throw new TypeError(`No mocked route for ${key}`);
    }
    const reply = await (typeof route === "function" ? route(request) : route);
    const hasJson = reply.json !== undefined;
    const body = hasJson ? JSON.stringify(reply.json) : (reply.text ?? null);
    const status = reply.status ?? 200;
    return new Response(status === 204 ? null : body, {
      status,
      headers: { "content-type": hasJson ? "application/json" : "text/plain", ...reply.headers },
    });
  });
  active = { spy, unmatched };
  return {
    calls,
    restore() {
      spy.mockRestore();
      if (active?.spy === spy) active = null;
    },
  };
}

/** Called after every test: restores `fetch` and fails the test that called an unmocked route. */
export function verifyAndRestoreFetch(): void {
  const current = active;
  active = null;
  current?.spy.mockRestore();
  if (current && current.unmatched.length > 0) {
    throw new Error(`Unmocked fetch calls: ${current.unmatched.join(", ")}`);
  }
}
