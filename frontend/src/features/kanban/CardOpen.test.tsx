import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { messages } from "../../messages";
import { boardRoutes } from "../../test/board";
import { mockFetch } from "../../test/mockFetch";
import { renderApp, SESSION } from "../../test/renderApp";

it("opens the task's own page when its title is clicked", async () => {
  mockFetch({
    "GET /api/session": { json: SESSION },
    ...boardRoutes(),
    "GET /api/tasks/t02/comments": { json: [] },
    "GET /api/tasks/t02/history": { json: [] },
    "GET /api/history/verify": { json: { ok: true, checked: 0, broken_at: null } },
  });
  const { history } = renderApp("/kanban/kairos");
  const backlog = within(await screen.findByRole("region", { name: messages.statuses.backlog }));
  const link = await backlog.findByRole("link", { name: "Export the board as CSV" });
  expect(link).toHaveAttribute("href", "/kanban/kairos/tasks/t02");
  await userEvent.click(link);
  expect(history?.at(-1)).toBe("/kanban/kairos/tasks/t02");
  expect(
    await screen.findByRole("heading", { level: 1, name: "Export the board as CSV" }),
  ).toBeInTheDocument();
});
