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
  expect(await problemOf(unwrap(move()))).toMatchObject({ status: 500, code: "unexpected" });
  vi.spyOn(globalThis, "fetch").mockRejectedValue(new TypeError("offline"));
  expect(await problemOf(unwrap(move()))).toMatchObject({ status: 0, code: "network" });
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
