import { fireEvent, screen, within } from "@testing-library/react";
import { messages } from "../../messages";
import { boardRoutes, LONG_TITLE, PROJECTS, task } from "../../test/board";
import { mockFetch } from "../../test/mockFetch";
import { renderApp, SESSION } from "../../test/renderApp";

const { kanban, statuses } = messages;

it("shows each project with its counts per column and its own tasks", async () => {
  mockFetch({ "GET /api/session": { json: SESSION }, ...boardRoutes() });
  renderApp("/kanban");
  const kairos = await screen.findByRole("region", { name: "Kairos" });
  expect(within(kairos).getByText(kanban.project("Development", "active"))).toBeInTheDocument();
  expect(await within(kairos).findByText(messages.count(statuses.backlog, 2))).toBeInTheDocument();
  expect(within(kairos).getByText(messages.count(statuses.in_progress, 1))).toBeInTheDocument();
  expect(within(kairos).getByText(messages.count(statuses.ready, 0))).toBeInTheDocument();
  expect(within(kairos).getByText("Fix the login redirect loop")).toBeInTheDocument();
  const row = within(kairos).getByText("Fix the login redirect loop").closest("li");
  if (!row) throw new Error("the task has no row");
  expect(within(row).getByRole("button", { name: "t06" })).toBeInTheDocument();
  expect(within(row).getByText("P0")).toHaveAttribute("data-priority", "P0");
  expect(within(row).getByText(statuses.in_progress)).toHaveAttribute("data-status", "in_progress");
  expect(within(row).getByRole("img", { name: "a1" })).toBeInTheDocument();
  const free = within(kairos).getByText("Export the board as CSV").closest("li");
  expect(free).toHaveTextContent(kanban.unassigned);
  expect(screen.getByRole("heading", { level: 1, name: messages.tabs.kanban })).toBeInTheDocument();
  expect(within(kairos).queryByText("Collect the vocabulary list")).not.toBeInTheDocument();

  const lab = screen.getByRole("region", { name: "Lab" });
  expect(within(lab).getByText(kanban.project("Research", "paused"))).toBeInTheDocument();
  expect(within(lab).getByText("Collect the vocabulary list")).toBeInTheDocument();
});

it("marks a blocked task with what blocks it", async () => {
  mockFetch({ "GET /api/session": { json: SESSION }, ...boardRoutes() });
  renderApp("/kanban");
  expect(await screen.findByText(kanban.blockedBy(["t06"]))).toBeInTheDocument();
});

it("keeps a very long title on one truncated line with the full text on hover", async () => {
  mockFetch({ "GET /api/session": { json: SESSION }, ...boardRoutes() });
  renderApp("/kanban");
  const title = await screen.findByText(LONG_TITLE);
  expect(title).toHaveAttribute("title", LONG_TITLE);
  expect(title).toHaveClass("truncate");
});

it("says when there are no projects, and when a project has no tasks", async () => {
  mockFetch({ "GET /api/session": { json: SESSION }, ...boardRoutes({ projects: [] }) });
  const first = renderApp("/kanban");
  const page = within(await screen.findByRole("main"));
  expect(await page.findByText(kanban.noProjects)).toBeInTheDocument();
  first.unmount();

  mockFetch({
    "GET /api/session": { json: SESSION },
    ...boardRoutes({ projects: PROJECTS, tasks: [] }),
  });
  renderApp("/kanban");
  const kairos = await screen.findByRole("region", { name: "Kairos" });
  expect(await within(kairos).findByText(kanban.noTasks)).toBeInTheDocument();
});

it("shows the blocked badge only for blockers that are still open", async () => {
  const tasks = [
    task({ id: "finished", title: "Done blocker", status: "done" }),
    task({ id: "w1", title: "Waits on a done task", blocked_by: ["finished"] }),
    task({ id: "w2", title: "Waits on an unknown task", blocked_by: ["finished", "ghost"] }),
  ];
  mockFetch({ "GET /api/session": { json: SESSION }, ...boardRoutes({ tasks }) });
  renderApp("/kanban");
  expect(await screen.findByText(kanban.blockedBy(["ghost"]))).toBeInTheDocument();
  expect(screen.queryByText(kanban.blockedBy(["finished"]))).not.toBeInTheDocument();
  expect(screen.getAllByText(/^Blocked by/)).toHaveLength(1);
});

it("says once, not once per project, that the tasks could not be loaded", async () => {
  mockFetch({
    "GET /api/session": { json: SESSION },
    ...boardRoutes(),
    "GET /api/tasks": { status: 500, text: "boom" },
  });
  renderApp("/kanban");
  expect(await screen.findByRole("alert")).toHaveTextContent(messages.preview.failed);
  expect(screen.getAllByRole("alert")).toHaveLength(1);
});

it("gives a project's address its own page: the way back, its name and its tasks only", async () => {
  mockFetch({ "GET /api/session": { json: SESSION }, ...boardRoutes() });
  renderApp("/kanban/lab");
  expect(await screen.findByRole("heading", { level: 1, name: "Lab" })).toBeInTheDocument();
  const crumbs = screen.getByRole("navigation", { name: messages.shell.breadcrumb });
  expect(within(crumbs).getByRole("link", { name: messages.tabs.kanban })).toHaveAttribute(
    "href",
    "/kanban",
  );
  const page = within(screen.getByRole("main"));
  expect(await page.findByText("Collect the vocabulary list")).toBeInTheDocument();
  expect(page.queryByText("Fix the login redirect loop")).not.toBeInTheDocument();
});

it("says a project that does not exist is not found, but not while the list loads", async () => {
  mockFetch({ "GET /api/session": { json: SESSION }, ...boardRoutes() });
  renderApp("/kanban/ghost");
  expect(screen.queryByText(messages.notFound)).not.toBeInTheDocument();
  expect(await screen.findByText(messages.notFound)).toBeInTheDocument();
});

it("opens a project from the sidebar when its id holds a colon", async () => {
  const web = { id: "web:ui", title: "Web UI", area: "Development", status: "active" as const };
  mockFetch({
    "GET /api/session": { json: SESSION },
    ...boardRoutes(),
    "GET /api/projects": { json: [...PROJECTS, web] },
  });
  renderApp("/kanban");
  const sidebar = within(await screen.findByRole("complementary"));
  const link = await sidebar.findByRole("link", { name: /Web UI/ });
  fireEvent.click(link);
  expect(await screen.findByRole("heading", { level: 1, name: "Web UI" })).toBeInTheDocument();
  expect(link).toHaveAttribute("aria-current", "page");
});
