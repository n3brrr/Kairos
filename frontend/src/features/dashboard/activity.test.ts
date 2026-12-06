import type { components } from "../../api/schema";
import { task } from "../../test/board";
import { activityRows } from "./activity";

type Event = components["schemas"]["EventResponse"];

let seq = 0;
const event = (fields: Partial<Event> & Pick<Event, "type">): Event => ({
  seq: ++seq,
  id: `e${seq}`,
  at: "2026-12-04T10:00:00Z",
  actor_kind: "agent",
  actor_id: "a1",
  via: null,
  entity_id: "t08",
  payload: {},
  reason: null,
  hash: "0".repeat(64),
  ...fields,
});

const TASKS = [
  task({ id: "t08", title: "Rate limit", status: "in_review" }),
  task({ id: "idea", title: "Idea", status: "proposed" }),
];
const texts = (events: Event[]) => activityRows(events, TASKS).map((row) => row.text);

describe("recent activity", () => {
  it.each([
    [{ type: "status_changed", payload: { to: "in_review" } }, "a1 sent t08 to review"],
    [{ type: "status_changed", payload: { to: "in_progress" } }, "a1 started t08"],
    [{ type: "status_changed", payload: { to: "ready" } }, "a1 moved t08 to Ready"],
    [{ type: "evidence_attached" }, "a1 attached evidence to t08"],
    [
      { type: "fields_updated", payload: { fields: ["delivery_summary"] } },
      "a1 wrote the delivery summary of t08",
    ],
    [{ type: "fields_updated", payload: { fields: ["title"] } }, "a1 edited t08"],
    [{ type: "project_status_changed" }, "a1: project status changed on t08"],
    [
      { type: "agent_registered", actor_kind: "orchestrator", entity_id: "zz" },
      "a1 registered the agent zz",
    ],
  ] as const)("words %j", (fields, text) => {
    expect(texts([event(fields as Partial<Event> & Pick<Event, "type">)])).toEqual([text]);
  });

  it("skips requests, proposals, ideas still proposed and the owner's own work", () => {
    expect(
      texts([
        event({ type: "approval_requested" }),
        event({ type: "project_proposed" }),
        event({ type: "item_created", entity_id: "idea" }),
        event({ type: "status_changed", actor_kind: "owner", payload: { to: "ready" } }),
        event({ type: "owner_logged_in", actor_kind: "system" }),
      ]),
    ).toEqual([]);
  });

  it("tells which gates the owner overrode, with the title and the reason", () => {
    const [row] = activityRows(
      [
        event({
          type: "gate_overridden",
          actor_kind: "owner",
          actor_id: "owner",
          payload: { gates: ["criteria_without_evidence", "empty_delivery_summary"] },
          reason: "Demo data.",
        }),
      ],
      TASKS,
    );
    expect(row?.text).toBe("You overrode 2 gates on t08");
    expect(row?.detail).toBe(
      "Rate limit · criteria_without_evidence, empty_delivery_summary · “Demo data.”",
    );
    expect(row?.taskId).toBe("t08");
  });

  it("keeps the five newest, newest first, and links only a task it knows", () => {
    const events = Array.from({ length: 7 }, () => event({ type: "evidence_attached" }));
    const rows = activityRows(events, TASKS);
    expect(rows.map((row) => row.seq)).toEqual(
      events
        .map((e) => e.seq)
        .sort((a, b) => b - a)
        .slice(0, 5),
    );
    expect(
      activityRows([event({ type: "evidence_attached", entity_id: "gone" })], TASKS)[0]?.taskId,
    ).toBeNull();
  });
});
