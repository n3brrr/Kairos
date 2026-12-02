import { messages } from "../messages";
import { mockFetch } from "../test/mockFetch";
import { api, onUnauthenticated, setCsrfToken } from "./client";
import { ApiProblem, unwrap } from "./problem";

afterEach(() => {
  setCsrfToken(null);
  onUnauthenticated(null);
});

const move = () =>
  api.POST("/api/tasks/{task_id}/move", {
    params: { path: { task_id: "t1" } },
    body: { to: "ready" },
  });

async function problemOf(promise: Promise<unknown>): Promise<ApiProblem> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof ApiProblem) return error;
    throw error;
  }
  throw new Error("expected an ApiProblem");
}

it("sends the CSRF token on a write and not on a read", async () => {
  const fetchMock = mockFetch({
    "GET /api/tasks": { json: [] },
    "POST /api/tasks/t1/move": { json: {} },
  });
  setCsrfToken("csrf-1");
  await unwrap(api.GET("/api/tasks"));
  await unwrap(move());
  expect(fetchMock.calls[0]?.headers.get("X-CSRF-Token")).toBeNull();
  expect(fetchMock.calls[1]?.headers.get("X-CSRF-Token")).toBe("csrf-1");
});

it("turns a refusal of the domain into an ApiProblem with its gates", async () => {
  mockFetch({
    "POST /api/tasks/t1/move": {
      status: 409,
      json: {
        code: "gate_failed",
        message: "A gate failed.",
        gates: [{ code: "no_criteria", message: "Needs a criterion." }],
      },
    },
  });
  const problem = await problemOf(unwrap(move()));
  expect(problem).toMatchObject({ status: 409, code: "gate_failed", message: "A gate failed." });
  expect(problem.gates).toEqual([{ code: "no_criteria", message: "Needs a criterion." }]);
});

it("keeps the wait of a locked account from Retry-After", async () => {
  mockFetch({
    "POST /api/session": {
      status: 429,
      json: { code: "locked", message: "Too many failed attempts." },
      headers: { "Retry-After": "120" },
    },
  });
  const problem = await problemOf(unwrap(api.POST("/api/session", { body: { password: "x" } })));
  expect(problem).toMatchObject({ status: 429, code: "locked", retryAfter: 120 });
});

it("names the fields of an invalid request", async () => {
  mockFetch({
    "POST /api/tasks/t1/move": {
      status: 422,
      json: {
        code: "invalid_request",
        message: "The request is not valid.",
        errors: [{ loc: ["body", "to"], msg: "bad", type: "enum" }],
      },
    },
  });
  const problem = await problemOf(unwrap(move()));
  expect(problem).toMatchObject({ status: 422, code: "invalid_request", fields: ["to"] });
});

it("answers a server error that is not a Problem, and a network failure, readably", async () => {
  mockFetch({ "POST /api/tasks/t1/move": { status: 500, text: "<html>boom</html>" } });
  expect(await problemOf(unwrap(move()))).toMatchObject({
    status: 500,
    code: "unexpected",
    message: messages.problems.unexpected(500),
  });
  vi.spyOn(globalThis, "fetch").mockRejectedValue(new TypeError("offline"));
  expect(await problemOf(unwrap(move()))).toMatchObject({
    status: 0,
    code: "network",
    message: messages.problems.network,
  });
});

it("calls a success whose body is not JSON unexpected, not a network failure", async () => {
  mockFetch({ "GET /api/tasks": { status: 200, text: "<html>a proxy page</html>" } });
  expect(await problemOf(unwrap(api.GET("/api/tasks")))).toMatchObject({ code: "unexpected" });
});

const BAD_CSRF = { status: 403, json: { code: "bad_csrf_token", message: "Wrong token." } };
const FRESH_SESSION = { json: { csrf_token: "csrf-2", expires_at: "2030-01-01T00:00:00Z" } };

it("refreshes a stale CSRF token once and retries the write with the new one", async () => {
  let attempts = 0;
  const fetchMock = mockFetch({
    "POST /api/tasks/t1/move": () => (++attempts === 1 ? BAD_CSRF : { json: { id: "t1" } }),
    "GET /api/session": FRESH_SESSION,
  });
  setCsrfToken("csrf-1");
  expect(await unwrap(move())).toEqual({ id: "t1" });
  const sent = fetchMock.calls.map((call) => [call.method, call.headers.get("X-CSRF-Token")]);
  expect(sent).toEqual([
    ["POST", "csrf-1"],
    ["GET", null],
    ["POST", "csrf-2"],
  ]);
  expect(await fetchMock.calls[2]?.json()).toEqual({ to: "ready" });
});

it("retries a stale CSRF token only once", async () => {
  const fetchMock = mockFetch({
    "POST /api/tasks/t1/move": BAD_CSRF,
    "GET /api/session": FRESH_SESSION,
  });
  setCsrfToken("csrf-1");
  expect((await problemOf(unwrap(move()))).code).toBe("bad_csrf_token");
  expect(fetchMock.calls).toHaveLength(3);
});

it("answers 401 when the session ended before the CSRF refresh", async () => {
  const fetchMock = mockFetch({
    "POST /api/tasks/t1/move": BAD_CSRF,
    "GET /api/session": { status: 401, json: { code: "unauthenticated", message: "Log in." } },
  });
  const handler = vi.fn();
  onUnauthenticated(handler);
  setCsrfToken("csrf-1");
  expect((await problemOf(unwrap(move()))).status).toBe(401);
  expect(handler).toHaveBeenCalledTimes(1);
  expect(fetchMock.calls).toHaveLength(2);
});

it("does not retry a 403 that is not about the CSRF token", async () => {
  const fetchMock = mockFetch({
    "POST /api/tasks/t1/move": { status: 403, json: { code: "bad_origin", message: "No." } },
  });
  setCsrfToken("csrf-1");
  expect((await problemOf(unwrap(move()))).code).toBe("bad_origin");
  expect(fetchMock.calls).toHaveLength(1);
});

it("tells the session about any 401, once per answer", async () => {
  mockFetch({
    "GET /api/tasks": { status: 401, json: { code: "unauthenticated", message: "Log in." } },
  });
  const handler = vi.fn();
  onUnauthenticated(handler);
  const problem = await problemOf(unwrap(api.GET("/api/tasks")));
  expect(problem.code).toBe("unauthenticated");
  expect(handler).toHaveBeenCalledTimes(1);
});
