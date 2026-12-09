import { QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Router } from "wouter";
import { memoryLocation } from "wouter/memory-location";
import { POLL_MS } from "../../api/queries";
import { makeQueryClient } from "../../api/queryClient";
import { messages } from "../../messages";
import { APPROVALS, boardRoutes, EMPTY_BOARD, PROPOSALS, task } from "../../test/board";
import { mockFetch } from "../../test/mockFetch";
import { renderApp, SESSION } from "../../test/renderApp";
import { Frame } from "./Frame";

const { shell } = messages;
const LONG_ID = "0123456789abcdef0123456789abcdef";
const BOARD = boardRoutes({
  tasks: [
    task({ id: LONG_ID, title: "Running", status: "in_progress", assignee: "a1" }),
    task({ id: "t08", title: "Delivered", status: "in_review", assignee: "a2" }),
    task({ id: "t04", title: "Research", project_id: "lab" }),
  ],
  agents: ["a1", "a2", "a3"].map((id) => ({
    id,
    kind: "agent" as const,
    allowed_task_types: [],
    allowed_project_ids: [],
    queue_limit: 3,
  })),
});

function frameAt(path: string, onLogout?: () => void | Promise<void>) {
  const { hook } = memoryLocation({ path });
  return render(
    <QueryClientProvider client={makeQueryClient()}>
      <Router hook={hook}>
        <Frame onLogout={onLogout}>content</Frame>
      </Router>
    </QueryClientProvider>,
  );
}

const mainNav = () => screen.getByRole("navigation", { name: shell.mainNav });
const tab = (name: string) => within(mainNav()).getByRole("link", { name: new RegExp(`^${name}`) });
const region = (name: string) => screen.getByRole("region", { name });

it("shows the brand, the host and the four tabs in order", async () => {
  mockFetch(EMPTY_BOARD);
  frameAt("/");
  expect(screen.getByText(messages.appName)).toBeInTheDocument();
  expect(screen.getByText(shell.owner(window.location.hostname))).toBeInTheDocument();
  expect(tab(messages.tabs.dashboard)).toHaveAttribute("href", "/");
  expect(tab(messages.tabs.kanban)).toHaveAttribute("href", "/kanban");
  expect(tab(messages.tabs.agents)).toHaveAttribute("href", "/agents");
  expect(tab(messages.tabs.others)).toHaveAttribute("href", "/others");
  const names = within(mainNav())
    .getAllByRole("link")
    .map((link) => link.textContent?.replace(/\d.*$/, ""));
  const { dashboard, kanban, agents, others } = messages.tabs;
  expect(names).toEqual([dashboard, kanban, agents, others]);
  await screen.findByText(messages.kanban.noProjects);
});

it("marks only the tab of the current page, also on a nested path", async () => {
  mockFetch(EMPTY_BOARD);
  frameAt("/kanban/p1");
  expect(tab(messages.tabs.kanban)).toHaveAttribute("aria-current", "page");
  expect(tab(messages.tabs.dashboard)).not.toHaveAttribute("aria-current");
  expect(tab(messages.tabs.others)).not.toHaveAttribute("aria-current");
  await screen.findByText(messages.kanban.noProjects);
});

it("counts the pending decisions on the Dashboard tab", async () => {
  mockFetch(BOARD);
  frameAt("/");
  const pending = APPROVALS.length + PROPOSALS.length;
  await waitFor(() =>
    expect(tab(messages.tabs.dashboard)).toHaveTextContent(
      `${messages.tabs.dashboard}${pending} ${shell.pending}`,
    ),
  );
});

it("shows no badge when nothing is pending", async () => {
  mockFetch(EMPTY_BOARD);
  frameAt("/");
  await screen.findByText(messages.kanban.noProjects);
  expect(tab(messages.tabs.dashboard)).toHaveTextContent(
    new RegExp(`^${messages.tabs.dashboard}$`),
  );
});

it("links each project to its board, with its task count", async () => {
  mockFetch(BOARD);
  frameAt("/kanban");
  const kairos = await within(region(shell.projects)).findByRole("link", { name: /Kairos/ });
  expect(kairos).toHaveAttribute("href", "/kanban/kairos");
  await waitFor(() => expect(kairos).toHaveTextContent(/Kairos2$/));
  expect(within(region(shell.projects)).getByRole("link", { name: /Lab/ })).toHaveTextContent(
    /Lab1$/,
  );
});

it("marks the project whose page is open", async () => {
  mockFetch(BOARD);
  frameAt("/kanban/kairos");
  const links = region(shell.projects);
  expect(await within(links).findByRole("link", { name: /Kairos/ })).toHaveAttribute(
    "aria-current",
    "page",
  );
  expect(within(links).getByRole("link", { name: /Lab/ })).not.toHaveAttribute("aria-current");
});

it("says what each agent is on", async () => {
  mockFetch(BOARD);
  frameAt("/");
  const agents = region(shell.agents);
  const working = await within(agents).findByRole("link", { name: /a1/ });
  await waitFor(() => expect(working).toHaveTextContent("01234567"));
  expect(working).not.toHaveTextContent(LONG_ID);
  expect(working).toHaveAccessibleName(shell.agentState("a1", "working", "01234567"));
  expect(working).toHaveAttribute("title", shell.agentState("a1", "working", "01234567"));
  expect(working).toHaveAttribute("href", "/agents");
  const waiting = within(agents).getByRole("link", { name: /a2/ });
  expect(waiting).toHaveTextContent("t08");
  expect(waiting).toHaveAccessibleName(shell.agentState("a2", "waiting", "t08"));
  const idle = within(agents).getByRole("link", { name: /a3/ });
  expect(idle).toHaveAccessibleName(shell.agentState("a3", "idle", null));
});

it.each(["/", "/kanban", "/kanban/kairos", "/kanban/kairos/tasks/t08", "/others", "/agents"])(
  "shows the projects and the agents on %s",
  async (path) => {
    mockFetch(EMPTY_BOARD);
    frameAt(path);
    await screen.findByText(/Synced/);
    expect(screen.getByRole("region", { name: shell.projects })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: shell.agents })).toBeInTheDocument();
  },
);

it("says when there are no projects and no agents", async () => {
  mockFetch(EMPTY_BOARD);
  frameAt("/");
  expect(await screen.findByText(messages.kanban.noProjects)).toBeInTheDocument();
  expect(await screen.findByText(messages.others.noAgents)).toBeInTheDocument();
});

it("shows no count while the lists are loading", async () => {
  const never = new Promise<never>(() => {});
  mockFetch({ ...BOARD, "GET /api/tasks": never, "GET /api/approvals": never });
  frameAt("/");
  const kairos = await within(region(shell.projects)).findByRole("link", { name: /Kairos/ });
  expect(kairos).toHaveTextContent(/Kairos$/);
  expect(tab(messages.tabs.dashboard)).toHaveTextContent(
    new RegExp(`^${messages.tabs.dashboard}$`),
  );
});

it("counts the seconds since the last refresh and warns when one fails", async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  try {
    mockFetch(EMPTY_BOARD);
    frameAt("/");
    expect(await screen.findByText(shell.synced(0))).toBeInTheDocument();
    await act(() => vi.advanceTimersByTimeAsync(3000));
    expect(screen.getByText(shell.synced(3))).toBeInTheDocument();
    mockFetch({ ...EMPTY_BOARD, "GET /api/tasks": { status: 500, text: "boom" } });
    await act(() => vi.advanceTimersByTimeAsync(POLL_MS));
    // The age stays on screen: it is stale, not never read.
    expect(await screen.findByText(/^Last synced/)).toHaveAttribute("title", shell.staleDetail);
  } finally {
    vi.useRealTimers();
  }
});

it("logs out, and stays and says so when the server refuses", async () => {
  mockFetch(EMPTY_BOARD);
  const user = userEvent.setup();
  const onLogout = vi.fn().mockRejectedValue(new Error("500"));
  frameAt("/", onLogout);
  await user.click(screen.getByRole("button", { name: messages.logout }));
  expect(onLogout).toHaveBeenCalledOnce();
  expect(await screen.findByRole("alert")).toHaveTextContent(messages.logoutFailed);
});

it("shows the Dashboard at the root", async () => {
  mockFetch({ ...EMPTY_BOARD, "GET /api/session": { json: SESSION } });
  renderApp("/");
  expect(await screen.findByRole("heading", { name: messages.tabs.dashboard })).toBeInTheDocument();
  expect(tab(messages.tabs.dashboard)).toHaveAttribute("aria-current", "page");
});

it("shows the not-found page for an address nobody serves", async () => {
  mockFetch({ ...EMPTY_BOARD, "GET /api/session": { json: SESSION } });
  renderApp("/nowhere");
  expect(await screen.findByText(messages.notFound)).toBeInTheDocument();
});

describe("the sidebar is the same on every page", () => {
  const PAGES = ["/", "/kanban", "/agents", "/others", "/kanban/kairos/tasks/t08"];

  it.each(PAGES)(
    "at %s it has the brand, search, navigation, projects, agents, sync and log out",
    async (path) => {
      mockFetch(BOARD);
      frameAt(path, () => undefined);
      const side = within(screen.getByRole("complementary"));
      expect(side.getByText(messages.appName)).toBeInTheDocument();
      expect(
        side.getByRole("button", { name: new RegExp(messages.search.button) }),
      ).toBeInTheDocument();
      expect(side.getByRole("navigation", { name: shell.mainNav })).toBeInTheDocument();
      expect(side.getByRole("region", { name: shell.projects })).toBeInTheDocument();
      expect(side.getByRole("region", { name: shell.agents })).toBeInTheDocument();
      expect(side.getByRole("button", { name: messages.logout })).toBeInTheDocument();
      expect(
        side.queryByRole("region", { name: messages.task.epics.title }),
      ).not.toBeInTheDocument();
      await within(region(shell.agents)).findByText("a1");
    },
  );

  it("marks the current navigation link with aria-current=page", async () => {
    mockFetch(BOARD);
    frameAt("/agents");
    expect(tab(messages.tabs.agents)).toHaveAttribute("aria-current", "page");
    await screen.findByText("a1");
  });

  it("draws its brand sphere on a canvas hidden from readers", () => {
    mockFetch(EMPTY_BOARD);
    const { container } = frameAt("/");
    const sphere = container.querySelector("aside canvas");
    expect(sphere).toHaveAttribute("aria-hidden", "true");
  });
});
