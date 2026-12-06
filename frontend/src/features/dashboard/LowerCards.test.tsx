import { screen, within } from "@testing-library/react";
import { messages } from "../../messages";
import { boardRoutes, EMPTY_BOARD, task } from "../../test/board";
import { mockFetch } from "../../test/mockFetch";
import { renderApp, SESSION } from "../../test/renderApp";

const { dashboard } = messages;
const region = (name: string) => screen.findByRole("region", { name });

function open(routes: Parameters<typeof mockFetch>[0]) {
  mockFetch({ "GET /api/session": { json: SESSION }, ...routes });
  return renderApp("/");
}

it("shows what agents did, with a link to the task", async () => {
  const events = [
    {
      seq: 1,
      id: "e1",
      at: new Date().toISOString(),
      actor_kind: "agent",
      actor_id: "a1",
      via: null,
      entity_id: "t08",
      type: "evidence_attached" as const,
      payload: {},
      reason: null,
      hash: "0".repeat(64),
    },
  ];
  open(boardRoutes({ events }));
  const card = within(await region(dashboard.activity.title));
  const link = await card.findByRole("link", { name: "t08" });
  expect(link).toHaveAttribute("href", "/kanban/kairos/tasks/t08");
  expect(link.closest("li")).toHaveTextContent("a1 attached evidence to t08");
  expect(link.closest("li")).toHaveTextContent("Rate-limit the token endpoint");
});

it("marks the owner's own override with a person, not two letters", async () => {
  const events = [
    {
      seq: 1,
      id: "e1",
      at: new Date().toISOString(),
      actor_kind: "owner",
      actor_id: "owner",
      via: null,
      entity_id: "t08",
      type: "gate_overridden" as const,
      payload: { gates: ["no_criteria"] },
      reason: "why",
      hash: "0".repeat(64),
    },
  ];
  open(boardRoutes({ events }));
  const card = within(await region(dashboard.activity.title));
  const you = await card.findByRole("img", { name: dashboard.activity.you });
  expect(you).toHaveTextContent("");
  expect(you.querySelector("svg")).not.toBeNull();
});

it("counts each unfinished epic, without the cancelled, and hides the finished", async () => {
  const child = (id: string, parent_id: string, status: "done" | "backlog" | "cancelled") =>
    task({ id, title: id, parent_id, status });
  open(
    boardRoutes({
      epics: [
        { id: "ui", project_id: "kairos", title: "Owner UI" },
        { id: "old", project_id: "kairos", title: "Finished" },
      ],
      tasks: [
        child("a", "ui", "done"),
        child("b", "ui", "backlog"),
        child("c", "ui", "cancelled"),
        child("d", "old", "done"),
      ],
    }),
  );
  const card = within(await region(dashboard.epics.title));
  const link = await card.findByRole("link", { name: "Owner UI" });
  expect(link).toHaveAttribute("href", "/kanban/kairos?epic=ui");
  expect(link.closest("li")).toHaveTextContent(dashboard.epics.done(1, 2));
  expect(link.closest("li")).toHaveTextContent(
    `Kairos · 1 ${messages.statuses.backlog.toLowerCase()}`,
  );
  expect(card.queryByText("Finished")).not.toBeInTheDocument();
});

it("says both are empty in their own words", async () => {
  open(EMPTY_BOARD);
  expect(
    await within(await region(dashboard.activity.title)).findByText(dashboard.activity.none),
  ).toBeInTheDocument();
  expect(
    await within(await region(dashboard.epics.title)).findByText(dashboard.epics.none),
  ).toBeInTheDocument();
});

it("keeps the page when the events cannot be read", async () => {
  open({ ...boardRoutes(), "GET /api/events": { status: 500, text: "boom" } });
  const card = within(await region(dashboard.activity.title));
  expect(await card.findByRole("alert", undefined, { timeout: 8000 })).toHaveTextContent(
    dashboard.couldNotLoad(dashboard.activity.title),
  );
  expect(
    await within(await region(dashboard.epics.title)).findByRole("link", { name: "Owner UI" }),
  ).toBeInTheDocument();
}, 12000);
