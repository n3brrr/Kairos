import { render, screen, within } from "@testing-library/react";
import { messages } from "../../messages";
import { PageHeader } from "./PageHeader";

it("shows the way here, the title as the page's heading, the summary and the actions", () => {
  render(
    <PageHeader
      crumbs={[{ label: "Kanban", href: "/kanban" }, { label: "Kairos" }]}
      icon="kanban"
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

it("keeps the whole of a long name within reach of the pointer", () => {
  const title = "x".repeat(10_000);
  render(
    <PageHeader
      crumbs={[{ label: "Kanban", href: "/kanban" }, { label: title }]}
      icon="kanban"
      title={title}
    />,
  );
  expect(screen.getByRole("heading", { level: 1 })).toHaveAttribute("title", title);
  const crumbs = screen.getByRole("navigation", { name: messages.shell.breadcrumb });
  expect(within(crumbs).getByText(title)).toHaveAttribute("title", title);
});
