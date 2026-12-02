import { screen, within } from "@testing-library/react";
import { messages } from "../../messages";
import { boardRoutes, LONG_TITLE, PROJECTS } from "../../test/board";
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
  expect(
    within(kairos).getByText(kanban.taskMeta("t06", "P0", "in_progress", "a1")),
  ).toBeInTheDocument();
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
  expect(await screen.findByText(kanban.noProjects)).toBeInTheDocument();
  first.unmount();

  mockFetch({
    "GET /api/session": { json: SESSION },
    ...boardRoutes({ projects: PROJECTS, tasks: [] }),
  });
  renderApp("/kanban");
  const kairos = await screen.findByRole("region", { name: "Kairos" });
  expect(await within(kairos).findByText(kanban.noTasks)).toBeInTheDocument();
});
