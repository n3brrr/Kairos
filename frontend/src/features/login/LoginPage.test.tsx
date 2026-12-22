import { act, fireEvent, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { api, setCsrfToken } from "../../api/client";
import { messages } from "../../messages";
import { EMPTY_BOARD } from "../../test/board";
import { mockFetch } from "../../test/mockFetch";
import { NOT_LOGGED, renderApp, SESSION } from "../../test/renderApp";

afterEach(() => setCsrfToken(null));

async function typePassword(text: string) {
  const user = userEvent.setup();
  await user.type(await screen.findByLabelText(messages.login.password), text);
  await user.click(screen.getByRole("button", { name: messages.login.submit }));
}

it("shows only the login form, and asks for no data, while logged out", async () => {
  const fetchMock = mockFetch({
    ...EMPTY_BOARD,
    "GET /api/session": { status: 401, json: NOT_LOGGED },
  });
  renderApp("/kanban");
  expect(await screen.findByLabelText(messages.login.password)).toBeInTheDocument();
  expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
  expect(fetchMock.calls.map((call) => new URL(call.url).pathname)).toEqual(["/api/session"]);
});

it("shows nothing but a loading state until the session is known", () => {
  mockFetch({ ...EMPTY_BOARD, "GET /api/session": { status: 401, json: NOT_LOGGED } });
  renderApp("/");
  expect(screen.getByText(messages.loading)).toBeInTheDocument();
  expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
});

it("shows the mockup's card: who signs in, and that it is only this computer", async () => {
  mockFetch({ ...EMPTY_BOARD, "GET /api/session": { status: 401, json: NOT_LOGGED } });
  renderApp("/");
  expect(await screen.findByText(messages.login.subtitle)).toBeInTheDocument();
  expect(screen.getByRole("heading", { level: 1, name: messages.appName })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Sign in" })).toBeInTheDocument();
  expect(screen.getByText(messages.login.onlyHere(window.location.hostname))).toBeInTheDocument();
});

it("keeps the form and says why when the password is wrong", async () => {
  mockFetch({
    ...EMPTY_BOARD,
    "GET /api/session": { status: 401, json: NOT_LOGGED },
    "POST /api/session": {
      status: 401,
      json: { code: "invalid_credentials", message: "Wrong password." },
    },
  });
  renderApp("/");
  await typePassword("nope");
  expect(await screen.findByRole("alert")).toHaveTextContent(messages.login.invalid);
  expect(screen.getByLabelText(messages.login.password)).toBeInTheDocument();
});

it("counts a lock down, with the button off until it ends", async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  try {
    mockFetch({
      ...EMPTY_BOARD,
      "GET /api/session": { status: 401, json: NOT_LOGGED },
      "POST /api/session": {
        status: 429,
        json: { code: "locked", message: "Too many failed attempts." },
        headers: { "Retry-After": "252" },
      },
    });
    renderApp("/");
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    await user.type(await screen.findByLabelText(messages.login.password), "nope");
    const submit = screen.getByRole("button", { name: messages.login.submit });
    await user.click(submit);
    // Only the fixed half is announced: a countdown inside the alert would be read every second.
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(/^Too many attempts\.$/);
    const notice = alert.parentElement;
    expect(notice).toHaveTextContent("Too many attempts. Try again in 4 min 12 s.");
    expect(submit).toBeDisabled();
    await act(() => vi.advanceTimersByTimeAsync(1000));
    expect(notice).toHaveTextContent("Too many attempts. Try again in 4 min 11 s.");
    await act(() => vi.advanceTimersByTimeAsync(251_000));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(submit).toBeEnabled();
  } finally {
    vi.useRealTimers();
  }
});

it("never shows a wrong wait, however long the page was open before", async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  const shown = new Set<string>();
  const watch = new MutationObserver(() => {
    const wait = document.body.textContent?.match(/Try again in [^.]+\./)?.[0];
    if (wait) shown.add(wait);
  });
  try {
    mockFetch({
      ...EMPTY_BOARD,
      "GET /api/session": { status: 401, json: NOT_LOGGED },
      "POST /api/session": {
        status: 429,
        json: { code: "locked", message: "Too many failed attempts." },
        headers: { "Retry-After": "30" },
      },
    });
    renderApp("/");
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const password = await screen.findByLabelText(messages.login.password);
    await act(() => vi.advanceTimersByTimeAsync(600_000));
    watch.observe(document.body, { childList: true, subtree: true, characterData: true });
    await user.type(password, "nope");
    const submit = screen.getByRole("button", { name: messages.login.submit });
    await user.click(submit);
    await screen.findByRole("alert");
    // The computer slept: the clock is past the end of the lock before the next tick.
    vi.setSystemTime(Date.now() + 3_600_000);
    await act(() => vi.advanceTimersByTimeAsync(1000));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(submit).toBeEnabled();
    // 30 s, or 29 s if a tick passed on a slow machine; never the ten minutes the page was open.
    expect(shown.size).toBeGreaterThan(0);
    for (const wait of shown) expect(wait).toMatch(/^Try again in (30|29) s\.$/);
  } finally {
    watch.disconnect();
    vi.useRealTimers();
  }
});

it.each([
  [45, "Too many attempts. Try again in 45 s."],
  [60, "Too many attempts. Try again in 1 min 0 s."],
])("words a wait of %i seconds", (seconds, text) => {
  expect(`${messages.login.lockedHead} ${messages.login.lockedWait(seconds)}`).toBe(text);
});

it("says the account is locked even when the server gives no wait", async () => {
  mockFetch({
    ...EMPTY_BOARD,
    "GET /api/session": { status: 401, json: NOT_LOGGED },
    "POST /api/session": { status: 429, json: { code: "locked", message: "Locked." } },
  });
  renderApp("/");
  await typePassword("nope");
  expect(await screen.findByRole("alert")).toHaveTextContent(messages.login.lockedNoWait);
  expect(screen.getByRole("button", { name: messages.login.submit })).toBeEnabled();
});

it("says the server cannot be reached when the login meets a network failure", async () => {
  mockFetch({
    ...EMPTY_BOARD,
    "GET /api/session": { status: 401, json: NOT_LOGGED },
    "POST /api/session": () => {
      throw new TypeError("offline");
    },
  });
  renderApp("/");
  await typePassword("x");
  expect(await screen.findByRole("alert")).toHaveTextContent(messages.problems.network);
});

it("says something went wrong instead of failing silently on a server error", async () => {
  mockFetch({
    ...EMPTY_BOARD,
    "GET /api/session": { status: 401, json: NOT_LOGGED },
    "POST /api/session": { status: 500, text: "boom" },
  });
  renderApp("/");
  await typePassword("x");
  expect(await screen.findByRole("alert")).toHaveTextContent(messages.login.failed);
});

it("lands on the address that was asked for after a good login", async () => {
  mockFetch({
    ...EMPTY_BOARD,
    "GET /api/session": { status: 401, json: NOT_LOGGED },
    "POST /api/session": { json: SESSION },
  });
  renderApp("/others");
  await typePassword("good");
  expect(
    await screen.findByRole("navigation", { name: messages.shell.mainNav }),
  ).toBeInTheDocument();
  expect(
    screen.getByRole("heading", { name: messages.others.title, level: 1 }),
  ).toBeInTheDocument();
});

it("goes to the Dashboard after a login made at /login", async () => {
  mockFetch({
    ...EMPTY_BOARD,
    "GET /api/session": { status: 401, json: NOT_LOGGED },
    "POST /api/session": { json: SESSION },
  });
  const { history } = renderApp("/login");
  await typePassword("good");
  expect(
    await screen.findByRole("heading", { name: messages.tabs.dashboard, level: 1 }),
  ).toBeInTheDocument();
  expect(screen.queryByText(messages.notFound)).not.toBeInTheDocument();
  expect(history.at(-1)).toBe("/");
});

it("logs out from the frame with the token of the login, and returns to the form", async () => {
  const fetchMock = mockFetch({
    ...EMPTY_BOARD,
    "GET /api/session": { status: 401, json: NOT_LOGGED },
    "POST /api/session": { json: SESSION },
    "DELETE /api/session": { status: 204 },
  });
  renderApp("/");
  await typePassword("good");
  const user = userEvent.setup();
  await user.click(await screen.findByRole("button", { name: messages.logout }));
  expect(await screen.findByLabelText(messages.login.password)).toBeInTheDocument();
  expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
  const logout = fetchMock.calls.find((call) => call.method === "DELETE");
  expect(logout?.headers.get("X-CSRF-Token")).toBe(SESSION.csrf_token);
});

it("stays in the frame and says so when the server does not confirm the log out", async () => {
  mockFetch({
    ...EMPTY_BOARD,
    "GET /api/session": { json: SESSION },
    "DELETE /api/session": { status: 500, text: "boom" },
  });
  renderApp("/");
  const user = userEvent.setup();
  await user.click(await screen.findByRole("button", { name: messages.logout }));
  expect(await screen.findByRole("alert")).toHaveTextContent(messages.logoutFailed);
  expect(screen.getByRole("navigation", { name: messages.shell.mainNav })).toBeInTheDocument();
});

it("swaps the frame for the form when a call answers 401 mid-use", async () => {
  mockFetch({
    ...EMPTY_BOARD,
    "GET /api/session": { json: SESSION },
    "GET /api/tasks": { status: 401, json: NOT_LOGGED },
  });
  renderApp("/kanban");
  await screen.findByRole("navigation", { name: messages.shell.mainNav });
  await act(async () => {
    await api.GET("/api/tasks");
  });
  expect(await screen.findByLabelText(messages.login.password)).toBeInTheDocument();
  expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
});

it("disables the button while the login is pending", async () => {
  let release: () => void = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  mockFetch({
    ...EMPTY_BOARD,
    "GET /api/session": { status: 401, json: NOT_LOGGED },
    "POST /api/session": held.then(() => ({ json: SESSION })),
  });
  renderApp("/");
  const user = userEvent.setup();
  await user.type(await screen.findByLabelText(messages.login.password), "x");
  await user.click(screen.getByRole("button", { name: messages.login.submit }));
  expect(screen.getByRole("button", { name: messages.login.submit })).toBeDisabled();
  release();
  expect(
    await screen.findByRole("navigation", { name: messages.shell.mainNav }),
  ).toBeInTheDocument();
});

describe("the login's small signs", () => {
  const logged = () =>
    mockFetch({
      ...EMPTY_BOARD,
      "GET /api/session": { status: 401, json: NOT_LOGGED },
      "POST /api/session": {
        status: 401,
        json: { code: "invalid_credentials", message: "Wrong password." },
      },
    });

  it("warns when Caps Lock is on, and stops when it is off", async () => {
    logged();
    renderApp("/");
    const field = await screen.findByLabelText(messages.login.password);
    fireEvent.keyDown(field, { key: "a", modifierCapsLock: true });
    expect(screen.getByRole("status")).toHaveTextContent(messages.login.capsLock);
    fireEvent.keyUp(field, { key: "a", modifierCapsLock: false });
    expect(screen.queryByText(messages.login.capsLock)).not.toBeInTheDocument();
  });

  it("shakes the form on a wrong password, with the same message", async () => {
    logged();
    const { container } = renderApp("/");
    await typePassword("nope");
    expect(await screen.findByRole("alert")).toHaveTextContent(messages.login.invalid);
    expect(container.querySelector("form")).toHaveClass("shake");
    expect(screen.getByLabelText(messages.login.password)).toHaveFocus();
  });

  it("draws the ribbon on its own line, hidden from readers", async () => {
    logged();
    const { container } = renderApp("/");
    await screen.findByLabelText(messages.login.password);
    expect(container.querySelector(".login-head canvas.ribbon")).toHaveAttribute(
      "aria-hidden",
      "true",
    );
  });
});
