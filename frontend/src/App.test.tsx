import { render, screen } from "@testing-library/react";
import { Router } from "wouter";
import { memoryLocation } from "wouter/memory-location";
import { App } from "./App";
import { messages } from "./messages";

it("renders the app name from the message catalog", () => {
  const { hook } = memoryLocation({ path: "/" });
  render(
    <Router hook={hook}>
      <App />
    </Router>,
  );
  expect(screen.getByRole("heading", { name: messages.appName })).toBeInTheDocument();
});
