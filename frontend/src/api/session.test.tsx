import { QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, waitFor } from "@testing-library/react";
import { mockFetch } from "../test/mockFetch";
import { api, setCsrfToken } from "./client";
import { ApiProblem } from "./problem";
import { makeQueryClient } from "./queryClient";
import { SessionProvider, useSession } from "./session";

afterEach(() => {
  setCsrfToken(null);
  localStorage.clear();
  sessionStorage.clear();
});

let current: ReturnType<typeof useSession>;
function Probe() {
  current = useSession();
  return <p>status:{current.status}</p>;
}
function mount(queryClient = makeQueryClient()) {
  return render(
    <QueryClientProvider client={queryClient}>
      <SessionProvider>
        <Probe />
      </SessionProvider>
    </QueryClientProvider>,
  );
}

const SESSION = { csrf_token: "csrf-9", expires_at: "2030-01-01T00:00:00Z" };
const NOT_LOGGED = { code: "unauthenticated", message: "Log in." };

it("is loading first and anonymous when the server says 401", async () => {
  mockFetch({ "GET /api/session": { status: 401, json: NOT_LOGGED } });
  mount();
  expect(screen.getByText("status:loading")).toBeInTheDocument();
  expect(await screen.findByText("status:anonymous")).toBeInTheDocument();
});

it("is authenticated when the cookie is valid, and writes carry the CSRF token", async () => {
  const fetchMock = mockFetch({
    "GET /api/session": { json: SESSION },
    "POST /api/tasks/t1/move": { json: {} },
  });
  mount();
  expect(await screen.findByText("status:authenticated")).toBeInTheDocument();
  await api.POST("/api/tasks/{task_id}/move", {
    params: { path: { task_id: "t1" } },
    body: { to: "ready" },
  });
  expect(fetchMock.calls[1]?.headers.get("X-CSRF-Token")).toBe("csrf-9");
});

it("logs in with the password, then logs out and forgets the token", async () => {
  const fetchMock = mockFetch({
    "GET /api/session": { status: 401, json: NOT_LOGGED },
    "POST /api/session": { json: SESSION },
    "DELETE /api/session": { status: 204 },
    "POST /api/tasks/t1/move": { status: 401, json: NOT_LOGGED },
  });
  mount();
  await screen.findByText("status:anonymous");
  await act(() => current.login("a-password"));
  expect(await screen.findByText("status:authenticated")).toBeInTheDocument();
  expect(await fetchMock.calls[1]?.json()).toEqual({ password: "a-password" });
  await act(() => current.logout());
  expect(await screen.findByText("status:anonymous")).toBeInTheDocument();
  expect(fetchMock.calls[2]?.headers.get("X-CSRF-Token")).toBe("csrf-9");
  await act(async () => {
    await api.POST("/api/tasks/{task_id}/move", {
      params: { path: { task_id: "t1" } },
      body: { to: "ready" },
    });
  });
  expect(fetchMock.calls[3]?.headers.get("X-CSRF-Token")).toBeNull();
});

it("takes a 401 on log out as logged out", async () => {
  mockFetch({
    "GET /api/session": { json: SESSION },
    "DELETE /api/session": { status: 401, json: NOT_LOGGED },
  });
  mount();
  await screen.findByText("status:authenticated");
  await act(() => current.logout());
  expect(await screen.findByText("status:anonymous")).toBeInTheDocument();
});

it.each([
  ["a server error", () => ({ status: 500, text: "boom" })],
  [
    "a network failure",
    () => {
      throw new TypeError("offline");
    },
  ],
])("stays logged in and says so when log out meets %s", async (_name, reply) => {
  mockFetch({ "GET /api/session": { json: SESSION }, "DELETE /api/session": reply });
  mount();
  await screen.findByText("status:authenticated");
  await act(async () => {
    await expect(current.logout()).rejects.toBeInstanceOf(ApiProblem);
  });
  expect(screen.getByText("status:authenticated")).toBeInTheDocument();
});

it("empties the query cache when the session ends, so no stale data shows after the next login", async () => {
  mockFetch({
    "GET /api/session": { json: SESSION },
    "GET /api/tasks": { status: 401, json: NOT_LOGGED },
    "POST /api/session": { json: SESSION },
    "DELETE /api/session": { status: 204 },
  });
  const queryClient = makeQueryClient();
  mount(queryClient);
  await screen.findByText("status:authenticated");
  queryClient.setQueryData(["tasks"], [{ id: "t1" }]);
  await act(async () => {
    await api.GET("/api/tasks");
  });
  await screen.findByText("status:anonymous");
  expect(queryClient.getQueryCache().getAll()).toHaveLength(0);
  await act(() => current.login("again"));
  queryClient.setQueryData(["tasks"], [{ id: "t1" }]);
  await act(() => current.logout());
  expect(queryClient.getQueryCache().getAll()).toHaveLength(0);
});

it("returns to anonymous when any later call answers 401", async () => {
  mockFetch({
    "GET /api/session": { json: SESSION },
    "GET /api/tasks": { status: 401, json: NOT_LOGGED },
  });
  mount();
  await screen.findByText("status:authenticated");
  await act(async () => {
    await api.GET("/api/tasks");
  });
  await waitFor(() => expect(screen.getByText("status:anonymous")).toBeInTheDocument());
});

it("keeps a failed login anonymous and rethrows the problem", async () => {
  mockFetch({
    "GET /api/session": { status: 401, json: NOT_LOGGED },
    "POST /api/session": {
      status: 401,
      json: { code: "invalid_credentials", message: "Wrong password." },
    },
  });
  mount();
  await screen.findByText("status:anonymous");
  await expect(act(() => current.login("nope"))).rejects.toMatchObject({
    code: "invalid_credentials",
  });
  expect(screen.getByText("status:anonymous")).toBeInTheDocument();
});

it("never writes to localStorage or sessionStorage after a login", async () => {
  mockFetch({
    "GET /api/session": { status: 401, json: NOT_LOGGED },
    "POST /api/session": { json: SESSION },
  });
  mount();
  await screen.findByText("status:anonymous");
  await act(() => current.login("a-password"));
  await screen.findByText("status:authenticated");
  expect(localStorage.length).toBe(0);
  expect(sessionStorage.length).toBe(0);
});
