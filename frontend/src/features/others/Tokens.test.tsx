import { QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Router } from "wouter";
import { memoryLocation } from "wouter/memory-location";
import { App } from "../../App";
import { makeQueryClient } from "../../api/queryClient";
import { SessionProvider } from "../../api/session";
import { messages } from "../../messages";
import { boardRoutes, type Token } from "../../test/board";
import { mockFetch } from "../../test/mockFetch";
import { NOT_LOGGED, SESSION } from "../../test/renderApp";

const { others } = messages;
const SECRET = `kai_${"s".repeat(43)}`;

const LIVE: Token = {
  id: "tok_live",
  agent_id: "a1",
  via: null,
  created_at: "2026-12-01T10:00:00Z",
  last_used_at: null,
  revoked_at: null,
};

/** The app with its query client in hand, so a test can look inside the caches. */
function mount() {
  const client = makeQueryClient();
  const { hook, searchHook, history } = memoryLocation({ path: "/others", record: true });
  const view = render(
    <QueryClientProvider client={client}>
      <SessionProvider>
        <Router hook={hook} searchHook={searchHook}>
          <App />
        </Router>
      </SessionProvider>
    </QueryClientProvider>,
  );
  return { client, history, ...view };
}

function routes(tokens: () => Token[], issue?: () => object) {
  return {
    "GET /api/session": { json: SESSION },
    ...boardRoutes(),
    "GET /api/tokens": () => ({ json: tokens() }),
    "POST /api/tokens":
      issue ??
      (() => ({
        json: { token_id: "tok_new", agent_id: "o1", via: null, secret: SECRET },
      })),
  };
}

async function issueFor(user: ReturnType<typeof userEvent.setup>, agent: string) {
  await user.click(await screen.findByRole("button", { name: others.issue }));
  const dialog = within(await screen.findByRole("dialog"));
  await user.selectOptions(dialog.getByLabelText(others.issueForm.agent), agent);
  await user.click(dialog.getByRole("button", { name: others.issueForm.submit }));
}

it("shows the secret once, with the new handle in the table", async () => {
  let tokens = [LIVE];
  mockFetch(
    routes(
      () => tokens,
      () => {
        tokens = [
          ...tokens,
          { ...LIVE, id: "tok_new", agent_id: "o1", created_at: new Date().toISOString() },
        ];
        return { json: { token_id: "tok_new", agent_id: "o1", via: null, secret: SECRET } };
      },
    ),
  );
  mount();
  const user = userEvent.setup();
  await issueFor(user, "o1");
  const panel = within(await screen.findByRole("region", { name: others.secret.label }));
  expect(panel.getByText(SECRET)).toBeInTheDocument();
  expect(panel.getByText(others.secret.warning)).toBeInTheDocument();
  expect(await screen.findByText("tok_new")).toBeInTheDocument();
});

it("keeps the secret out of every cache, storage and the address, and drops it on Done", async () => {
  mockFetch(routes(() => [LIVE]));
  const { client, history } = mount();
  const user = userEvent.setup();
  await issueFor(user, "o1");
  await screen.findByText(SECRET);
  const kept = () =>
    JSON.stringify([
      client
        .getQueryCache()
        .getAll()
        .map((query) => query.state.data),
      client
        .getMutationCache()
        .getAll()
        .map((mutation) => mutation.state),
      { ...localStorage },
      { ...sessionStorage },
      history,
    ]);
  expect(kept()).not.toContain(SECRET);
  await user.click(screen.getByRole("button", { name: others.secret.done }));
  expect(screen.queryByText(SECRET)).not.toBeInTheDocument();
  expect(document.body.textContent).not.toContain(SECRET);
  expect(kept()).not.toContain(SECRET);
});

it("drops the secret when the page is left", async () => {
  mockFetch(routes(() => [LIVE]));
  mount();
  const user = userEvent.setup();
  await issueFor(user, "o1");
  await screen.findByText(SECRET);
  await user.click(screen.getByRole("link", { name: new RegExp(`^${messages.tabs.dashboard}`) }));
  expect(document.body.textContent).not.toContain(SECRET);
  await user.click(screen.getByRole("link", { name: messages.tabs.others }));
  await screen.findByRole("heading", { level: 1, name: others.title });
  expect(document.body.textContent).not.toContain(SECRET);
});

it("copies the secret, and says what to do when the clipboard refuses", async () => {
  mockFetch(routes(() => [LIVE]));
  mount();
  const user = userEvent.setup();
  await issueFor(user, "o1");
  await screen.findByText(SECRET);
  const write = vi.fn().mockRejectedValue(new Error("denied"));
  const original = Object.getOwnPropertyDescriptor(navigator, "clipboard");
  onTestFinished(() => {
    if (original) Object.defineProperty(navigator, "clipboard", original);
    else Reflect.deleteProperty(navigator, "clipboard");
  });
  Object.defineProperty(navigator, "clipboard", {
    value: { writeText: write },
    configurable: true,
  });
  await user.click(screen.getByRole("button", { name: others.secret.copy }));
  expect(await screen.findByRole("alert")).toHaveTextContent(others.secret.copyFailed);
  write.mockResolvedValue(undefined);
  await user.click(screen.getByRole("button", { name: others.secret.copy }));
  expect(await screen.findByRole("button", { name: others.secret.copied })).toBeInTheDocument();
  expect(write).toHaveBeenCalledWith(SECRET);
});

it("turns Issue off while a secret is on screen, so it cannot be replaced unseen", async () => {
  mockFetch(routes(() => [LIVE]));
  mount();
  const user = userEvent.setup();
  await issueFor(user, "o1");
  await screen.findByText(SECRET);
  expect(screen.getByRole("button", { name: others.issue })).toBeDisabled();
  await user.click(screen.getByRole("button", { name: others.secret.done }));
  expect(screen.getByRole("button", { name: others.issue })).toBeEnabled();
});

it("shows a handle of its real length cut to its first characters, whole in its title", async () => {
  const handle = `tok_${"a1b2c3d4e5f6a7b8"}`;
  mockFetch(routes(() => [{ ...LIVE, id: handle }]));
  mount();
  const cut = await screen.findByText(handle.slice(0, 8));
  expect(cut).toHaveAttribute("title", handle);
});

it("closes the revoke dialog when the token was already revoked elsewhere", async () => {
  mockFetch({
    ...routes(() => [LIVE]),
    "POST /api/tokens/tok_live/revoke": {
      status: 409,
      json: { code: "wrong_status", message: "Already revoked." },
    },
  });
  mount();
  const user = userEvent.setup();
  await user.click(await screen.findByRole("button", { name: others.revokeLabel("tok_live") }));
  const dialog = within(await screen.findByRole("dialog"));
  await user.click(dialog.getByRole("button", { name: others.revoke }));
  await vi.waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
});

it("shows the duplicate refusal inside the dialog", async () => {
  mockFetch(
    routes(
      () => [LIVE],
      () => ({
        status: 409,
        json: { code: "already_exists", message: "That agent already has an active token." },
      }),
    ),
  );
  mount();
  const user = userEvent.setup();
  await issueFor(user, "a1");
  expect(await screen.findByRole("alert")).toHaveTextContent("already has an active token");
  expect(screen.queryByRole("region", { name: others.secret.label })).not.toBeInTheDocument();
});

it("asks before revoking, then marks the row", async () => {
  let tokens = [LIVE];
  const fetch = mockFetch({
    ...routes(() => tokens),
    "POST /api/tokens/tok_live/revoke": () => {
      tokens = [{ ...LIVE, revoked_at: "2026-12-05T10:00:00Z" }];
      return { json: tokens[0] };
    },
  });
  mount();
  const user = userEvent.setup();
  await user.click(await screen.findByRole("button", { name: others.revokeLabel("tok_live") }));
  expect(fetch.calls.some((call) => call.url.endsWith("/revoke"))).toBe(false);
  await user.click(await screen.findByRole("button", { name: others.keep }));
  expect(fetch.calls.some((call) => call.url.endsWith("/revoke"))).toBe(false);
  await user.click(screen.getByRole("button", { name: others.revokeLabel("tok_live") }));
  const dialog = within(await screen.findByRole("dialog"));
  expect(dialog.getByRole("button", { name: others.revoke })).toHaveClass("danger");
  await user.click(dialog.getByRole("button", { name: others.revoke }));
  expect(await screen.findByText(others.revoked)).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: others.revokeLabel("tok_live") })).toBeNull();
});

it("leaves only the login, and no secret, when a 401 arrives with the panel open", async () => {
  let expired = false;
  mockFetch({
    ...routes(() => [LIVE]),
    "GET /api/session": () => (expired ? { status: 401, json: NOT_LOGGED } : { json: SESSION }),
    "GET /api/tokens": () => (expired ? { status: 401, json: NOT_LOGGED } : { json: [LIVE] }),
  });
  const { client } = mount();
  const user = userEvent.setup();
  await issueFor(user, "o1");
  await screen.findByText(SECRET);
  expired = true;
  await client.refetchQueries({ queryKey: ["tokens"] });
  expect(await screen.findByLabelText(messages.login.password)).toBeInTheDocument();
  expect(document.body.textContent).not.toContain(SECRET);
});
