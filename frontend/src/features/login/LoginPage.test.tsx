import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { setCsrfToken } from "../../api/client";
import { messages } from "../../messages";
import { mockFetch } from "../../test/mockFetch";
import { NOT_LOGGED, renderApp, SESSION } from "../../test/renderApp";

afterEach(() => setCsrfToken(null));

async function typePassword(text: string) {
  const user = userEvent.setup();
  await user.type(await screen.findByLabelText(messages.login.password), text);
  await user.click(screen.getByRole("button", { name: messages.login.submit }));
}

it("shows only the login form, and asks for no data, while logged out", async () => {
  const fetchMock = mockFetch({ "GET /api/session": { status: 401, json: NOT_LOGGED } });
  renderApp("/kanban");
  expect(await screen.findByLabelText(messages.login.password)).toBeInTheDocument();
  expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
  expect(fetchMock.calls.map((call) => new URL(call.url).pathname)).toEqual(["/api/session"]);
});

it("shows nothing but a loading state until the session is known", () => {
  mockFetch({ "GET /api/session": { status: 401, json: NOT_LOGGED } });
  renderApp("/");
  expect(screen.getByText(messages.loading)).toBeInTheDocument();
  expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
});

it("keeps the form and says why when the password is wrong", async () => {
  mockFetch({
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

it("shows how long to wait when the account is locked", async () => {
  mockFetch({
    "GET /api/session": { status: 401, json: NOT_LOGGED },
    "POST /api/session": {
      status: 429,
      json: { code: "locked", message: "Too many failed attempts." },
      headers: { "Retry-After": "120" },
    },
  });
  renderApp("/");
  await typePassword("nope");
  expect(await screen.findByRole("alert")).toHaveTextContent(messages.login.locked(120));
});

it("says something went wrong instead of failing silently on a server error", async () => {
  mockFetch({
    "GET /api/session": { status: 401, json: NOT_LOGGED },
    "POST /api/session": { status: 500, text: "boom" },
  });
  renderApp("/");
  await typePassword("x");
  expect(await screen.findByRole("alert")).toHaveTextContent(messages.login.failed);
});

it("lands on the address that was asked for after a good login", async () => {
  mockFetch({
    "GET /api/session": { status: 401, json: NOT_LOGGED },
    "POST /api/session": { json: SESSION },
  });
  renderApp("/others");
  await typePassword("good");
  expect(await screen.findByRole("navigation")).toBeInTheDocument();
  expect(screen.getByRole("heading", { name: messages.tabs.others, level: 2 })).toBeInTheDocument();
});

it("logs out from the frame and returns to the form", async () => {
  mockFetch({
    "GET /api/session": { json: SESSION },
    "DELETE /api/session": { status: 204 },
  });
  renderApp("/");
  const user = userEvent.setup();
  await user.click(await screen.findByRole("button", { name: messages.logout }));
  expect(await screen.findByLabelText(messages.login.password)).toBeInTheDocument();
  expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
});

it("disables the button while the login is pending", async () => {
  let release: () => void = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  const json = { "content-type": "application/json" };
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    if ((input as Request).method === "GET") {
      return new Response(JSON.stringify(NOT_LOGGED), { status: 401, headers: json });
    }
    await held;
    return new Response(JSON.stringify(SESSION), { headers: json });
  });
  renderApp("/");
  const user = userEvent.setup();
  await user.type(await screen.findByLabelText(messages.login.password), "x");
  await user.click(screen.getByRole("button", { name: messages.login.submit }));
  expect(screen.getByRole("button", { name: messages.login.submit })).toBeDisabled();
  release();
  expect(await screen.findByRole("navigation")).toBeInTheDocument();
});
