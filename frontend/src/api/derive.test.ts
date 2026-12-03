import { APPROVALS, PROPOSALS, task } from "../test/board";
import { agentActivity, blockedTasks, criteriaMet, pendingCount, queueUsed } from "./derive";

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
  expect(pendingCount(APPROVALS, PROPOSALS)).toBe(APPROVALS.length + PROPOSALS.length);
});
