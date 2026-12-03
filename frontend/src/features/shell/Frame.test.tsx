import { render, screen, within } from "@testing-library/react";
import { Router } from "wouter";
import { memoryLocation } from "wouter/memory-location";
import { messages } from "../../messages";
import { EMPTY_BOARD } from "../../test/board";
import { mockFetch } from "../../test/mockFetch";
import { renderApp, SESSION } from "../../test/renderApp";
import { Frame } from "./Frame";

function at(path: string, ui: React.ReactNode) {
  const { hook } = memoryLocation({ path });
  return render(<Router hook={hook}>{ui}</Router>);
}

function tab(name: string) {
  const nav = screen.getByRole("navigation");
  return within(nav).getByRole("link", { name });
}

it("shows the three tabs with the names of the message catalog", () => {
  at("/", <Frame>content</Frame>);
  expect(tab(messages.tabs.dashboard)).toHaveAttribute("href", "/");
  expect(tab(messages.tabs.kanban)).toHaveAttribute("href", "/kanban");
  expect(tab(messages.tabs.others)).toHaveAttribute("href", "/others");
  expect(screen.getByRole("heading", { name: messages.appName })).toBeInTheDocument();
});

it("marks only the tab of the current page, also on a nested path", () => {
  at("/kanban/p1", <Frame>content</Frame>);
  expect(tab(messages.tabs.kanban)).toHaveAttribute("aria-current", "page");
  expect(tab(messages.tabs.dashboard)).not.toHaveAttribute("aria-current");
  expect(tab(messages.tabs.others)).not.toHaveAttribute("aria-current");
});

it("calls onLogout from the log out button, when there is one", async () => {
  const onLogout = vi.fn();
  at("/", <Frame onLogout={onLogout}>content</Frame>);
  screen.getByRole("button", { name: messages.logout }).click();
  expect(onLogout).toHaveBeenCalledOnce();
});

it("shows the Dashboard at the root", async () => {
  mockFetch({ ...EMPTY_BOARD, "GET /api/session": { json: SESSION } });
  renderApp("/");
  expect(
    await screen.findByRole("heading", { name: messages.tabs.dashboard, level: 2 }),
  ).toBeInTheDocument();
  expect(tab(messages.tabs.dashboard)).toHaveAttribute("aria-current", "page");
});

it("shows the not-found page for an address nobody serves", async () => {
  mockFetch({ ...EMPTY_BOARD, "GET /api/session": { json: SESSION } });
  renderApp("/nowhere");
  expect(await screen.findByText(messages.notFound)).toBeInTheDocument();
});
