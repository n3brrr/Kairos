import { APPROVALS, PROPOSALS, task } from "../../test/board";
import { decisions } from "./decisions";

const [delivery, cancellation] = APPROVALS as [
  (typeof APPROVALS)[number],
  (typeof APPROVALS)[number],
];
const [project] = PROPOSALS as [(typeof PROPOSALS)[number]];
const ask = (task_id: string, requested_at?: string) => ({ ...delivery, task_id, requested_at });
const order = (...args: Parameters<typeof decisions>) =>
  decisions(...args).map((one) => one.subject);

describe("what waits for the owner, in order", () => {
  it("puts first what holds up the most open tasks", () => {
    const tasks = [
      task({ id: "a", title: "a", priority: "P0" }),
      task({ id: "b", title: "b" }),
      task({ id: "w1", title: "w1", blocked_by: ["b"] }),
      task({ id: "w2", title: "w2", blocked_by: ["b"], status: "done" }),
    ];
    const found = decisions([ask("a"), ask("b")], [], tasks);
    expect(found.map((one) => one.subject)).toEqual(["b", "a"]);
    expect(found[0]?.holds.map((held) => held.id)).toEqual(["w1"]);
  });

  it("then by priority, projects after every task", () => {
    const tasks = [
      task({ id: "low", title: "l", priority: "P3" }),
      task({ id: "top", title: "t", priority: "P0" }),
    ];
    expect(order([ask("low"), ask("gone"), ask("top")], [project], tasks)).toEqual([
      "top",
      "low",
      "gone",
      "sandbox",
    ]);
  });

  it("then the oldest request first, those without a time last", () => {
    const tasks = ["a", "b", "c"].map((id) => task({ id, title: id }));
    const requests = [
      ask("a"),
      ask("b", "2026-12-04T10:00:00Z"),
      ask("c", "2026-12-03T10:00:00+02:00"),
    ];
    expect(order(requests, [], tasks)).toEqual(["c", "b", "a"]);
  });

  it("names the kind of each", () => {
    expect(decisions([delivery, cancellation], [project], []).map((one) => one.kind)).toEqual([
      "delivery",
      "cancellation",
      "project",
    ]);
  });
});
