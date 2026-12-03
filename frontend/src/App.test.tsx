import { screen, within } from "@testing-library/react";
import { messages } from "./messages";
import { EMPTY_BOARD } from "./test/board";
import { mockFetch } from "./test/mockFetch";
import { renderApp, SESSION } from "./test/renderApp";

it("renders the app name from the message catalog once logged in", async () => {
  mockFetch({ ...EMPTY_BOARD, "GET /api/session": { json: SESSION } });
  renderApp("/");
  const sidebar = await screen.findByRole("complementary");
  expect(within(sidebar).getByText(messages.appName)).toBeInTheDocument();
});
