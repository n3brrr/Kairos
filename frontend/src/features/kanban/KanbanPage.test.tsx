import { fireEvent, screen, within } from "@testing-library/react";
import { messages } from "../../messages";
import { boardRoutes, PROJECTS } from "../../test/board";
import { mockFetch } from "../../test/mockFetch";
import { renderApp, SESSION } from "../../test/renderApp";

const { kanban, statuses } = messages;

function open(path: string, routes: Parameters<typeof mockFetch>[0] = {}) {
  mockFetch({ "GET /api/session": { json: SESSION }, ...boardRoutes(), ...routes });
  return renderApp(path);
}

const main = async () => within(await screen.findByRole("main"));

describe("the list of projects", () => {
  it("shows each project with a link, its area and status, and a count per column", async () => {
    open("/kanban");
    const page = await main();
    const link = await page.findByRole("link", { name: "Kairos" });
    expect(link).toHaveAttribute("href", "/kanban/kairos");
    const kairos = within(page.getByRole("region", { name: "Kairos" }));
    expect(kairos.getByText(kanban.project("Development", "active"))).toBeInTheDocument();
    expect(await kairos.findByText(messages.count(statuses.backlog, 2))).toBeInTheDocument();
    expect(kairos.getByText(messages.count(statuses.ready, 0))).toBeInTheDocument();
    expect(kairos.queryByText("Fix the login redirect loop")).not.toBeInTheDocument();
    expect(page.getByRole("region", { name: "Lab" })).toBeInTheDocument();
    expect(page.getByRole("heading", { level: 1, name: messages.tabs.kanban })).toBeInTheDocument();
    expect(await page.findByText(kanban.overview(2, 9))).toBeInTheDocument();
    expect(kairos.getByText(messages.count(statuses.ready, 0))).toHaveAttribute(
      "data-zero",
      "true",
    );
    expect(kanban.project("Development", "active")).toBe("Development · Active");
  });

  it("says when there are no projects", async () => {
    open("/kanban", boardRoutes({ projects: [] }));
    const page = await main();
    expect(await page.findByText(kanban.noProjects)).toBeInTheDocument();
  });

  it("says once, not once per project, that the tasks could not be loaded", async () => {
    open("/kanban", { "GET /api/tasks": { status: 500, text: "boom" } });
    expect(await screen.findByRole("alert")).toHaveTextContent(messages.preview.failed);
    expect(screen.getAllByRole("alert")).toHaveLength(1);
  });
});

describe("a project's page", () => {
  it("shows the way back, the name with nothing above it, and what the project holds", async () => {
    open("/kanban/kairos");
    const page = await main();
    const title = await page.findByRole("heading", { level: 1, name: "Kairos" });
    expect(title.closest("header")?.querySelector("svg, .project-badge")).toBeNull();
    const crumbs = page.getByRole("navigation", { name: messages.shell.breadcrumb });
    expect(within(crumbs).getByRole("link", { name: messages.tabs.kanban })).toHaveAttribute(
      "href",
      "/kanban",
    );
    const area = page.getByText("Development");
    expect(area).toHaveClass("truncate");
    expect(area).toHaveAttribute("title", "Development");
    expect(page.getByText(kanban.projectStatus("active"))).toHaveAttribute("data-status", "active");
    expect(await page.findByText(kanban.holds(7, 1))).toBeInTheDocument();
  });

  it("counts one task and no epic in the singular and the plural", () => {
    expect(kanban.holds(1, 0)).toBe("1 task · 0 epics");
    expect(kanban.holds(23, 2)).toBe("23 tasks · 2 epics");
    expect(kanban.holds(23, null)).toBe("23 tasks");
  });

  it("does not guess the number of epics when they cannot be read", async () => {
    open("/kanban/kairos", { "GET /api/epics": { status: 500, text: "boom" } });
    const page = await main();
    expect(await page.findByText(kanban.holds(7, null))).toBeInTheDocument();
    expect(page.queryByText(/epic/)).not.toBeInTheDocument();
  });

  it.each(["/kanban/ghost", "/kanban/a%2Fb"])("says %s is not found", async (path) => {
    open(path);
    expect(screen.queryByText(messages.notFound)).not.toBeInTheDocument();
    expect(await screen.findByText(messages.notFound)).toBeInTheDocument();
  });

  it("opens from the sidebar when its id holds a colon", async () => {
    const web = { id: "web:ui", title: "Web UI", area: "Development", status: "active" as const };
    open("/kanban", { "GET /api/projects": { json: [...PROJECTS, web] } });
    const sidebar = within(await screen.findByRole("complementary"));
    const link = await sidebar.findByRole("link", { name: /Web UI/ });
    fireEvent.click(link);
    expect(await screen.findByRole("heading", { level: 1, name: "Web UI" })).toBeInTheDocument();
    expect(link).toHaveAttribute("aria-current", "page");
  });
});
