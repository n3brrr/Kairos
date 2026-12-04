import type { DndContextProps } from "@dnd-kit/core";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { POLL_MS } from "../../api/queries";
import { messages } from "../../messages";
import { boardRoutes, LONG_TITLE, TASKS, type Task, task } from "../../test/board";
import { mockFetch, type Reply } from "../../test/mockFetch";
import { renderApp, SESSION } from "../../test/renderApp";

// The real DndContext, with its props kept so a test can send the events a drag sends: jsdom has no
// layout, so a real drag cannot land on a column there. The end-to-end run drags with a mouse.
const drag = vi.hoisted(() => ({ props: null as unknown }));
vi.mock("@dnd-kit/core", async (original) => {
  const actual = await original<typeof import("@dnd-kit/core")>();
  return {
    ...actual,
    DndContext: (props: DndContextProps) => {
      drag.props = props;
      return <actual.DndContext {...props} />;
    },
  };
});

const { kanban, statuses } = messages;
const context = () => drag.props as Required<DndContextProps>;
const event = (taskId: string, over: string | null) =>
  ({ active: { id: taskId }, over: over === null ? null : { id: over } }) as never;

const pickUp = (taskId: string) => act(() => context().onDragStart(event(taskId, null)));
const letGo = (taskId: string, over: string | null) =>
  act(async () => context().onDragEnd(event(taskId, over)));
async function drop(taskId: string, to: Task["status"]) {
  pickUp(taskId);
  await letGo(taskId, to);
}

afterEach(() => vi.useRealTimers());

type Routes = Parameters<typeof mockFetch>[0];

async function open(routes: Routes = {}, tasks: Task[] = TASKS) {
  const fetchMock = mockFetch({
    "GET /api/session": { json: SESSION },
    ...boardRoutes({ tasks }),
    ...routes,
  });
  renderApp("/kanban/kairos");
  await screen.findByRole("region", { name: statuses.backlog });
  return fetchMock;
}

const column = (status: Task["status"]) =>
  within(screen.getByRole("region", { name: statuses[status] }));
const card = (id: string) => screen.getByRole("article", { name: new RegExp(`^${id}`) });
const bodies = (calls: Request[]) =>
  Promise.all(calls.filter((call) => call.method === "POST").map((call) => call.json()));
const reads = (calls: Request[]) =>
  calls.filter((call) => new URL(call.url).pathname === "/api/tasks").length;

const t02 = TASKS.find((candidate) => candidate.id === "t02") as Task;
const MOVE = "POST /api/tasks/t02/move";
const moved = (status: Task["status"]): Reply => ({ json: { ...t02, status } });
const refusal = (status: number, code: string, gates: object[] = []): Reply => ({
  status,
  json: { code, message: `refused: ${code}`, gates },
});
const noCriteria = [{ code: "no_criteria", message: "Needs a criterion." }];

/** Each reply in turn; the last one again after that. */
function inTurn(...replies: Reply[]) {
  let at = 0;
  return () => replies[Math.min(at++, replies.length - 1)] as Reply;
}

function held() {
  let release: (reply: Reply) => void = () => {};
  const reply = new Promise<Reply>((resolve) => {
    release = resolve;
  });
  return { reply, release: (value: Reply) => release(value) };
}

describe("the columns", () => {
  it("shows the seven columns in order, each with its count", async () => {
    await open();
    const board = screen.getByRole("region", { name: kanban.board });
    const names = within(board)
      .getAllByRole("region")
      .map((region) => region.getAttribute("aria-label"));
    expect(names).toEqual([
      statuses.proposed,
      statuses.backlog,
      statuses.ready,
      statuses.in_progress,
      statuses.in_review,
      statuses.done,
      statuses.cancelled,
    ]);
    const counts = (status: Task["status"]) =>
      screen.getByRole("region", { name: statuses[status] }).querySelector(".column-count");
    expect(counts("backlog")).toHaveTextContent("2");
    expect(counts("ready")).toHaveTextContent("0");
    expect(counts("in_progress")).toHaveTextContent("1");
    expect(column("backlog").getByText("Export the board as CSV")).toBeInTheDocument();
    expect(screen.queryByText("Collect the vocabulary list")).not.toBeInTheDocument();
  });

  it("shows on a card what the owner needs to see", async () => {
    const tasks = [
      task({
        id: "c1",
        title: "With everything",
        priority: "P0",
        assignee: "stranger",
        labels: ["ui", "api"],
        blocked_by: ["ghost"],
        criteria: [
          { id: "a", text: "One", evidence: [{ kind: "link", content: "x", added_by: "a1" }] },
          { id: "b", text: "Two", evidence: [] },
        ] as Task["criteria"],
      }),
      task({ id: "t08", title: "Delivered", status: "in_review", assignee: "a1" }),
      task({ id: "t06", title: "Asked to cancel", status: "in_progress" }),
    ];
    await open({}, tasks);
    const full = within(card("c1"));
    expect(full.getByRole("button", { name: "c1" })).toBeInTheDocument();
    expect(full.getByText("P0")).toHaveAttribute("data-priority", "P0");
    expect(full.getByText(kanban.blockedBy(["ghost"]))).toBeInTheDocument();
    expect(full.getByText("ui")).toBeInTheDocument();
    expect(full.getByText("stranger")).toBeInTheDocument();
    expect(full.getByRole("progressbar", { name: kanban.criteria(1, 2) })).toBeInTheDocument();
    expect(full.getByText("1/2")).toBeInTheDocument();
    expect(await within(card("t08")).findByText(kanban.waitingApproval)).toBeInTheDocument();
    const other = within(card("t06"));
    expect(other.queryByText(kanban.waitingApproval)).not.toBeInTheDocument();
    expect(other.queryByRole("progressbar")).not.toBeInTheDocument();
    expect(other.getByText(kanban.unassigned)).toBeInTheDocument();
  });

  it("cuts a very long title and keeps it whole on hover", async () => {
    await open({}, [task({ id: "long", title: LONG_TITLE.repeat(14) })]);
    const title = within(card("long")).getByText(LONG_TITLE.repeat(14));
    expect(title).toHaveAttribute("title", LONG_TITLE.repeat(14));
    expect(title).toHaveClass("card-title");
  });

  it("renders five hundred cards", async () => {
    const many = Array.from({ length: 500 }, (_, i) => task({ id: `n${i}`, title: `Task ${i}` }));
    await open({}, many);
    expect(column("backlog").getAllByRole("article")).toHaveLength(500);
  });

  it("shows the ten newest done tasks and the rest on request", async () => {
    const done = Array.from({ length: 13 }, (_, i) =>
      task({ id: `d${i}`, title: `Finished ${i}`, status: "done" }),
    );
    await open({}, done);
    expect(column("done").getAllByRole("article")).toHaveLength(10);
    expect(column("done").queryByText("Finished 2")).not.toBeInTheDocument();
    expect(column("done").getByText("Finished 3")).toBeInTheDocument();
    fireEvent.click(column("done").getByRole("button", { name: kanban.more(3) }));
    expect(column("done").getAllByRole("article")).toHaveLength(13);
  });
});

it("draws the lock on a blocked card and the warning on a refusal, as the mockup does", async () => {
  await open({ "POST /api/tasks/t02/move": refusal(409, "gate_failed", noCriteria) });
  const blocked = within(card("t11")).getByText(kanban.blockedBy(["t06"]));
  expect(blocked.querySelector("svg")).not.toBeNull();
  await drop("t02", "ready");
  const bar = await screen.findByRole("alert");
  expect(bar.querySelector(".refusal-icon svg")).not.toBeNull();
});

describe("ids made by the UI", () => {
  const long = "0123456789abcdef0123456789abcdef";
  const other = "fedcba9876543210fedcba9876543210";

  it("cuts a long blocker to eight characters, names two and counts the rest", async () => {
    const blocked = task({ id: long, title: "Waits", blocked_by: [other, "ghost", "third"] });
    await open({ [`POST /api/tasks/${long}/move`]: refusal(409, "gate_failed", noCriteria) }, [
      blocked,
    ]);
    const badge = within(card("01234567")).getByText(kanban.blockedBy(["fedcba98", "ghost"], 1));
    expect(badge).toHaveAttribute("title", kanban.blockedBy([other, "ghost", "third"]));
    expect(kanban.blockedBy(["a", "b"], 1)).toBe("Blocked by a, b +1");
    await drop(long, "ready");
    const bar = await screen.findByRole("alert");
    expect(bar).toHaveTextContent(kanban.wentBack("01234567", "backlog"));
    fireEvent.click(within(bar).getByRole("button", { name: kanban.moveAnyway }));
    expect(
      screen.getByRole("dialog", { name: kanban.overrideTitle("01234567", "ready") }),
    ).toBeInTheDocument();
    expect(context().accessibility.announcements?.onDragStart(event(long, null))).toBe(
      kanban.drag.pickedUp("01234567"),
    );
  });
});

it("keeps a cancelled card quiet: its id, its title and why", async () => {
  const gone = task({ id: "t10", title: "Gone", status: "cancelled", labels: ["ui"] });
  await open({ "GET /api/tasks/t10/history": { json: [] } }, [gone]);
  fireEvent.click(screen.getByRole("button", { name: kanban.cancelledStrip(1) }));
  const quiet = within(column("cancelled").getByRole("article"));
  expect(quiet.getByText("Gone")).toBeInTheDocument();
  expect(quiet.queryByText("P2")).not.toBeInTheDocument();
  expect(quiet.queryByText(kanban.unassigned)).not.toBeInTheDocument();
  expect(quiet.queryByText("ui")).not.toBeInTheDocument();
});

it("polls again after a new login when the session ended with a move still waiting", async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  const first = held();
  const gone: Reply = { status: 401, json: { code: "unauthenticated", message: "Log in." } };
  const fetchMock = await open({
    "POST /api/session": { json: SESSION },
    [MOVE]: first.reply,
    "POST /api/tasks/t11/move": gone,
  });
  await drop("t02", "ready");
  await drop("t11", "ready");
  await act(async () => first.release(gone));
  fireEvent.change(await screen.findByLabelText(messages.login.password), {
    target: { value: "again" },
  });
  await act(async () =>
    fireEvent.click(screen.getByRole("button", { name: messages.login.submit })),
  );
  await screen.findByRole("region", { name: statuses.backlog });
  const before = reads(fetchMock.calls);
  await act(() => vi.advanceTimersByTimeAsync(POLL_MS * 2));
  await waitFor(() => expect(reads(fetchMock.calls)).toBeGreaterThan(before));
});

describe("a drag", () => {
  it("moves the card before the server answers, saying what the owner saw", async () => {
    const answer = held();
    const fetchMock = await open({ [MOVE]: answer.reply });
    await drop("t02", "ready");
    expect(await column("ready").findByText("Export the board as CSV")).toBeInTheDocument();
    await act(async () => answer.release(moved("ready")));
    expect(await bodies(fetchMock.calls)).toEqual([{ to: "ready", expected_status: "backlog" }]);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("sends nothing when the card is dropped on its own column or outside", async () => {
    const fetchMock = await open();
    await drop("t02", "backlog");
    pickUp("t02");
    await letGo("t02", null);
    expect(await bodies(fetchMock.calls)).toEqual([]);
  });

  it("says the status the owner saw when picking up, not one that arrived during the drag", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const late = held();
    let asked = 0;
    const fetchMock = await open({
      "GET /api/tasks": () => (asked++ === 0 ? { json: TASKS } : late.reply),
      [MOVE]: refusal(409, "stale"),
    });
    await act(() => vi.advanceTimersByTimeAsync(POLL_MS));
    await waitFor(() => expect(asked).toBe(2));
    pickUp("t02");
    const meanwhile = TASKS.map((one) =>
      one.id === "t02" ? { ...one, status: "ready" as const } : one,
    );
    await act(async () => late.release({ json: meanwhile }));
    expect(await column("ready").findByText("Export the board as CSV")).toBeInTheDocument();
    await letGo("t02", "in_progress");
    await waitFor(async () =>
      expect(await bodies(fetchMock.calls)).toEqual([
        { to: "in_progress", expected_status: "backlog" },
      ]),
    );
  });

  it("does not poll while a card is held, and polls again once it is let go", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const fetchMock = await open();
    pickUp("t02");
    const before = reads(fetchMock.calls);
    await act(() => vi.advanceTimersByTimeAsync(POLL_MS * 3));
    expect(reads(fetchMock.calls)).toBe(before);
    act(() => context().onDragCancel(event("t02", null)));
    await act(() => vi.advanceTimersByTimeAsync(POLL_MS));
    await waitFor(() => expect(reads(fetchMock.calls)).toBeGreaterThan(before));
  });

  it("announces the card and the column by name", async () => {
    await open();
    const { announcements, screenReaderInstructions } = context().accessibility;
    expect(screenReaderInstructions?.draggable).toBe(kanban.drag.instructions);
    expect(announcements?.onDragStart(event("t02", null))).toBe(kanban.drag.pickedUp("t02"));
    expect(announcements?.onDragOver(event("t02", "ready"))).toBe(kanban.drag.over("t02", "ready"));
    expect(announcements?.onDragEnd(event("t02", "ready"))).toBe(
      kanban.drag.dropped("t02", "ready"),
    );
    expect(announcements?.onDragEnd(event("t02", null))).toBe(kanban.drag.outside("t02"));
    expect(announcements?.onDragCancel(event("t02", null))).toBe(kanban.drag.cancelled("t02"));
  });
});

describe("a refused move", () => {
  it("returns the card, lists the gates and moves anyway only with a reason", async () => {
    const fetchMock = await open({
      [MOVE]: inTurn(refusal(409, "gate_failed", noCriteria), moved("ready")),
    });
    await drop("t02", "ready");
    const bar = await screen.findByRole("alert");
    expect(bar).toHaveTextContent(kanban.wentBack("t02", "backlog"));
    expect(bar).toHaveTextContent("refused: gate_failed");
    expect(bar).toHaveTextContent(kanban.gate("no_criteria"));
    expect(column("backlog").getByText("Export the board as CSV")).toBeInTheDocument();

    fireEvent.click(within(bar).getByRole("button", { name: kanban.moveAnyway }));
    const dialog = within(screen.getByRole("dialog"));
    const confirm = dialog.getByRole("button", { name: kanban.confirmMove });
    expect(confirm).toBeDisabled();
    fireEvent.change(dialog.getByRole("textbox"), { target: { value: "   " } });
    expect(confirm).toBeDisabled();
    fireEvent.change(dialog.getByRole("textbox"), { target: { value: " It is trivial. " } });
    await act(async () => fireEvent.click(confirm));
    await waitFor(() => expect(screen.queryByRole("alert")).not.toBeInTheDocument());
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect((await bodies(fetchMock.calls))[1]).toEqual({
      to: "ready",
      expected_status: "backlog",
      override_reason: "It is trivial.",
    });
    expect(column("ready").getByText("Export the board as CSV")).toBeInTheDocument();
  });

  it("closes the notice when the owner dismisses it", async () => {
    await open({ [MOVE]: refusal(409, "gate_failed", noCriteria) });
    await drop("t02", "ready");
    const bar = await screen.findByRole("alert");
    fireEvent.click(within(bar).getByRole("button", { name: kanban.dismiss }));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("does not offer to move anyway past a gate nobody may override", async () => {
    await open({
      [MOVE]: refusal(409, "gate_failed", [{ code: "agent_busy", message: "Busy." }]),
    });
    await drop("t02", "ready");
    const bar = await screen.findByRole("alert");
    expect(within(bar).queryByRole("button", { name: kanban.moveAnyway })).not.toBeInTheDocument();
  });

  it("asks for the reason the server wants, then sends it", async () => {
    const fetchMock = await open({
      [MOVE]: inTurn(refusal(422, "reason_required"), moved("ready")),
    });
    await drop("t02", "ready");
    const dialog = within(await screen.findByRole("dialog"));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    fireEvent.change(dialog.getByRole("textbox"), { target: { value: "Needs rework" } });
    await act(async () =>
      fireEvent.click(dialog.getByRole("button", { name: kanban.confirmMove })),
    );
    expect((await bodies(fetchMock.calls))[1]).toEqual({
      to: "ready",
      expected_status: "backlog",
      reason: "Needs rework",
    });
  });

  it("keeps the reason already given when it then moves past a gate", async () => {
    const fetchMock = await open({
      [MOVE]: inTurn(
        refusal(422, "reason_required"),
        refusal(409, "gate_failed", noCriteria),
        moved("ready"),
      ),
    });
    await drop("t02", "ready");
    const type = async (text: string) => {
      const dialog = within(await screen.findByRole("dialog"));
      fireEvent.change(dialog.getByRole("textbox"), { target: { value: text } });
      await act(async () =>
        fireEvent.click(dialog.getByRole("button", { name: kanban.confirmMove })),
      );
    };
    await type("Reopen it");
    fireEvent.click(await screen.findByRole("button", { name: kanban.moveAnyway }));
    await type("I checked");
    expect((await bodies(fetchMock.calls))[2]).toEqual({
      to: "ready",
      expected_status: "backlog",
      reason: "Reopen it",
      override_reason: "I checked",
    });
  });

  it("sends nothing when the owner closes the question", async () => {
    const fetchMock = await open({ [MOVE]: refusal(422, "reason_required") });
    await drop("t02", "ready");
    const dialog = within(await screen.findByRole("dialog"));
    fireEvent.click(dialog.getByRole("button", { name: kanban.keep }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(await bodies(fetchMock.calls)).toHaveLength(1);
  });

  it("shows where the card really is when it had moved meanwhile", async () => {
    const meanwhile = TASKS.map((one) =>
      one.id === "t02" ? { ...one, status: "in_progress" as const } : one,
    );
    let moves = 0;
    await open({
      "GET /api/tasks": () => ({ json: moves === 0 ? TASKS : meanwhile }),
      [MOVE]: () => {
        moves += 1;
        return refusal(409, "stale");
      },
    });
    await drop("t02", "ready");
    expect(await column("in_progress").findByText("Export the board as CSV")).toBeInTheDocument();
    const bar = screen.getByRole("alert");
    expect(bar).toHaveTextContent(kanban.changedMeanwhile);
    expect(bar).toHaveTextContent(kanban.wentBack("t02", "in_progress"));
    expect(within(bar).queryByRole("button", { name: kanban.moveAnyway })).not.toBeInTheDocument();
  });
});

describe("the cancelled column", () => {
  const history = (reason: string | null, actor: { kind: string; id: string }) => ({
    json: [
      {
        seq: 1,
        id: "e1",
        at: "2026-12-01T10:00:00Z",
        actor_kind: "owner",
        actor_id: "owner",
        via: null,
        entity_id: "t10",
        type: "status_changed",
        payload: { from: "backlog", to: "cancelled" },
        reason: "The first time",
      },
      {
        seq: 5,
        id: "e5",
        at: "2026-12-02T10:00:00Z",
        actor_kind: actor.kind,
        actor_id: actor.id,
        via: null,
        entity_id: "t10",
        type: "status_changed",
        payload: { from: "backlog", to: "cancelled" },
        reason,
      },
    ],
  });
  const HISTORY = "GET /api/tasks/t10/history";
  const asked = (calls: Request[]) => calls.filter((call) => call.url.endsWith("/history")).length;
  const expand = () =>
    fireEvent.click(screen.getByRole("button", { name: kanban.cancelledStrip(1) }));

  it("reads no history until it is opened, then says who cancelled and why", async () => {
    const fetchMock = await open({
      [HISTORY]: history("No longer needed", { kind: "owner", id: "owner" }),
    });
    expect(screen.queryByText("Try a different icon set")).not.toBeInTheDocument();
    expect(asked(fetchMock.calls)).toBe(0);
    expand();
    expect(
      await screen.findByText(kanban.cancelledBy(kanban.you, "No longer needed")),
    ).toBeInTheDocument();
    expect(column("cancelled").getByText("Try a different icon set")).toBeInTheDocument();
    fireEvent.click(column("cancelled").getByRole("button", { name: kanban.collapse }));
    expect(screen.queryByText("Try a different icon set")).not.toBeInTheDocument();
  });

  it("names another actor, with no separator when there is no reason", async () => {
    await open({ [HISTORY]: history(null, { kind: "agent", id: "a1" }) });
    expand();
    expect(await screen.findByText(kanban.cancelledBy("a1", null))).toBeInTheDocument();
    expect(kanban.cancelledBy("a1", null)).toBe("Cancelled by a1");
  });

  it("says so when the reason cannot be read", async () => {
    await open({ [HISTORY]: { status: 500, text: "boom" } });
    expand();
    expect(await screen.findByText(kanban.historyFailed)).toBeInTheDocument();
  });
});
