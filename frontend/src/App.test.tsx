import { screen } from "@testing-library/react";
import { messages } from "./messages";
import { mockFetch } from "./test/mockFetch";
import { renderApp, SESSION } from "./test/renderApp";

it("renders the app name from the message catalog once logged in", async () => {
  mockFetch({ "GET /api/session": { json: SESSION } });
  renderApp("/");
  expect(await screen.findByRole("heading", { name: messages.appName })).toBeInTheDocument();
});
