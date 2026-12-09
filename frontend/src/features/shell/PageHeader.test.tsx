import { render, screen, within } from "@testing-library/react";
import { messages } from "../../messages";
import { PageHeader } from "./PageHeader";

it("shows the way here, the title as the page's heading, the summary and the actions", () => {
  render(
    <PageHeader
      crumbs={[{ label: "Kanban", href: "/kanban" }, { label: "Kairos" }]}
      title="Kairos"
      summary="3 tasks"
      actions={<button type="button">New task</button>}
    />,
  );
  const crumbs = screen.getByRole("navigation", { name: messages.shell.breadcrumb });
  expect(within(crumbs).getByRole("link", { name: "Kanban" })).toHaveAttribute("href", "/kanban");
  expect(within(crumbs).getByText("Kairos")).toHaveAttribute("aria-current", "page");
  expect(screen.getByRole("heading", { level: 1, name: "Kairos" })).toBeInTheDocument();
  expect(screen.getByText("3 tasks")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "New task" })).toBeInTheDocument();
});

it("draws a decorative ribbon beside the title, hidden from readers", () => {
  const { container } = render(<PageHeader crumbs={[{ label: "Kanban" }]} title="Kairos" />);
  const ribbon = container.querySelector(".page-title canvas");
  expect(ribbon).toHaveAttribute("aria-hidden", "true");
  expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Kairos");
});

it("keeps the whole of a long name within reach of the pointer", () => {
  const title = "x".repeat(10_000);
  render(
    <PageHeader crumbs={[{ label: "Kanban", href: "/kanban" }, { label: title }]} title={title} />,
  );
  expect(screen.getByRole("heading", { level: 1 })).toHaveAttribute("title", title);
  const crumbs = screen.getByRole("navigation", { name: messages.shell.breadcrumb });
  expect(within(crumbs).getByText(title)).toHaveAttribute("title", title);
});

it("puts nothing above the title: no icon", () => {
  const { container } = render(<PageHeader crumbs={[{ label: "Kanban" }]} title="Lab" />);
  expect(container.querySelector("svg")).toBeNull();
});
