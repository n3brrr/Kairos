import { ACCESS, AGENTS, APPROVALS, PROPOSALS, TASKS, task } from "../test/board";
import {
  agentActivity,
  blockedTasks,
  blockerGroups,
  criteriaMet,
  pendingCount,
  queueUsed,
  slots,
} from "./derive";

const mine = (id: string, status: Parameters<typeof task>[0]["status"], assignee = "a1") =>
  task({ id, title: id, status, assignee });

it("counts a queue as the ready and in progress tasks of the agent", () => {
  const tasks = [
    mine("1", "ready"),
    mine("2", "in_progress"),
    mine("3", "in_review"),
    mine("4", "done"),
    mine("5", "ready", "other"),
  ];
  expect(queueUsed("a1", tasks)).toBe(2);
});

describe("agentActivity", () => {
  it("is working on the task in progress, even with another in review", () => {
    const tasks = [mine("r", "in_review"), mine("p", "in_progress")];
    expect(agentActivity("a1", tasks)).toEqual({ state: "working", taskId: "p" });
  });

  it("is waiting with only a task in review", () => {
    expect(agentActivity("a1", [mine("r", "in_review")])).toEqual({
      state: "waiting",
      taskId: "r",
    });
  });

  it("is idle otherwise", () => {
    expect(agentActivity("a1", [mine("1", "ready"), mine("2", "in_progress", "other")])).toEqual({
      state: "idle",
      taskId: null,
    });
  });
});

it("counts a criterion as met when it has evidence", () => {
  const criteria = [
    { id: "c1", text: "one", evidence: [{ kind: "note", content: "done", added_by: "a1" }] },
    { id: "c2", text: "two", evidence: [] },
  ];
  expect(criteriaMet(task({ id: "t", title: "t", criteria }))).toEqual({ met: 1, total: 2 });
});

it("lists the open tasks that an open blocker still blocks", () => {
  const tasks = [
    task({ id: "open", title: "o", status: "in_progress" }),
    task({ id: "closed", title: "c", status: "done" }),
    task({ id: "waits", title: "w", blocked_by: ["open"] }),
    task({ id: "free", title: "f", blocked_by: ["closed"] }),
    task({ id: "over", title: "v", status: "cancelled", blocked_by: ["open"] }),
    task({ id: "lost", title: "l", blocked_by: ["unknown"] }),
  ];
  expect(blockedTasks(tasks).map((t) => t.id)).toEqual(["waits", "lost"]);
});

it("adds the pending requests and proposals", () => {
  expect(pendingCount(APPROVALS, PROPOSALS, ACCESS)).toBe(
    APPROVALS.length + PROPOSALS.length + ACCESS.length,
  );
});

describe("agent slots and blockers", () => {
  it("adds the queues of the agents, not the orchestrator", () => {
    expect(slots(AGENTS, TASKS)).toEqual({ used: 1, total: 3 });
    expect(slots([], TASKS)).toEqual({ used: 0, total: 0 });
  });

  it("groups the waiting tasks by open blocker, the most waited for first", () => {
    const tasks = [
      task({ id: "b", title: "B" }),
      task({ id: "a", title: "A" }),
      task({ id: "w1", title: "1", blocked_by: ["b", "gone"] }),
      task({ id: "w2", title: "2", blocked_by: ["b"] }),
      task({ id: "w3", title: "3", blocked_by: ["a"], status: "done" }),
    ];
    const groups = blockerGroups(tasks);
    expect(groups.map((g) => [g.blocker, g.waiting.map((t) => t.id)])).toEqual([
      ["b", ["w1", "w2"]],
      ["gone", ["w1"]],
    ]);
    expect(groups[0]?.task?.title).toBe("B");
    expect(groups[1]?.task).toBeUndefined();
  });
});
