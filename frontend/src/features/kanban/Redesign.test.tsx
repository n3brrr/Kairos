import type { DndContextProps } from "@dnd-kit/core";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { messages } from "../../messages";
import { boardRoutes, LONG_TITLE, TASKS, type Task, task } from "../../test/board";
import { mockFetch, type Reply } from "../../test/mockFetch";
import { renderApp, SESSION } from "../../test/renderApp";
import kanbanCss from "./kanban.css?raw";

// jsdom has no layout: the real DndContext gets the events a drag would send (see Board.test.tsx).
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
const event = (over: string | null) =>
  ({ active: { id: "t02" }, over: over === null ? null : { id: over } }) as never;
async function drop(to: Task["status"]) {
  act(() => context().onDragStart(event(null)));
  await act(async () => context().onDragEnd(event(to)));
}

const t02 = TASKS.find((candidate) => candidate.id === "t02") as Task;
const MOVE = "POST /api/tasks/t02/move";
const REFUSED: Reply = {
  status: 409,
  json: {
    code: "gate_failed",
    message: "Not ready.",
    gates: [{ code: "no_criteria", message: "Needs a criterion." }],
  },
};

function open(path: string, routes: Parameters<typeof mockFetch>[0] = {}) {
  mockFetch({ "GET /api/session": { json: SESSION }, ...boardRoutes(), ...routes });
  return renderApp(path);
}
const card = (id: string) => screen.findByRole("article", { name: new RegExp(`^${id} `) });

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("the board", () => {
  it("fits six columns and the Cancelled strip", () => {
    expect(kanbanCss).toContain("grid-template-columns: repeat(6, minmax(160px, 1fr)) 44px;");
  });

  it("draws Cancelled as a strip that opens its column", async () => {
    open("/kanban/kairos", { "GET /api/tasks/t10/history": { json: [] } });
    const strip = await screen.findByRole("button", { name: kanban.cancelledStrip(1) });
    expect(strip).toHaveClass("strip");
    fireEvent.click(strip);
    expect(await card("t10")).toBeInTheDocument();
  });

  it("marks each column with its status shape", async () => {
    open("/kanban/kairos");
    const column = await screen.findByRole("region", { name: statuses.in_progress });
    expect(column).toHaveClass("panel", "column");
    expect(column.querySelector("header .sd.in_progress")).toHaveAttribute("aria-hidden", "true");
  });

  it("puts the labels, the blocker and the approval that waits in tags", async () => {
    const tasks = [
      task({ id: "c1", title: "Waits", labels: ["ui"], blocked_by: ["ghost"] }),
      task({ id: "t08", title: "Delivered", status: "in_review" }),
    ];
    open("/kanban/kairos", boardRoutes({ tasks }));
    const waits = within(await card("c1"));
    expect(waits.getByText("ui")).toHaveClass("tag", "lbl");
    expect(waits.getByText(kanban.blockedBy(["ghost"]))).toHaveClass("tag", "blocked");
    const delivered = within(await card("t08"));
    expect(await delivered.findByText(kanban.waitingApproval)).toHaveClass("tag", "need");
  });

  it("shows the whole title of a card in a tooltip only when it is cut", async () => {
    const title = LONG_TITLE.repeat(14);
    open("/kanban/kairos", boardRoutes({ tasks: [task({ id: "long", title })] }));
    const text = within(await card("long")).getByText(title);
    vi.useFakeTimers({ shouldAdvanceTime: true });
    fireEvent.pointerEnter(text);
    act(() => vi.advanceTimersByTime(500));
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
    fireEvent.pointerLeave(text);
    vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockReturnValue(300);
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(60);
    fireEvent.pointerEnter(text);
    act(() => vi.advanceTimersByTime(500));
    expect(screen.getByRole("tooltip")).toHaveTextContent(title);
  });

  it("dims the card that was picked up and lifts its copy", async () => {
    open("/kanban/kairos");
    const original = await card("t02");
    // The keyboard sensor scrolls to the card; jsdom cannot.
    original.scrollIntoView = () => {};
    original.focus();
    fireEvent.keyDown(original, { code: "Space" });
    await waitFor(() => expect(original).toHaveClass("dragging"));
    expect(document.querySelector(".card.picked")).toHaveTextContent(t02.title);
  });
});

describe("a move", () => {
  it("shakes the card and says why in a banner when it is refused", async () => {
    open("/kanban/kairos", { [MOVE]: REFUSED });
    await card("t02");
    await drop("ready");
    const bar = await screen.findByRole("alert");
    expect(bar).toHaveClass("banner");
    expect(bar).toHaveTextContent("Not ready.");
    const refused = await card("t02");
    expect(refused).toHaveClass("shake");
    expect(refused).not.toHaveClass("flash");
    await waitFor(() => expect(refused).not.toHaveClass("shake"), { timeout: 2000 });
  });

  it("flashes the card and says so only once the server took it", async () => {
    let release: (reply: Reply) => void = () => {};
    const reply = new Promise<Reply>((resolve) => {
      release = resolve;
    });
    open("/kanban/kairos", { [MOVE]: reply });
    await card("t02");
    await drop("ready");
    const said = kanban.moved("t02", "ready");
    expect(await card("t02")).not.toHaveClass("flash");
    expect(screen.queryByText(said)).not.toBeInTheDocument();
    await act(async () => release({ json: { ...t02, status: "ready" } }));
    expect(await screen.findByText(said)).toBeInTheDocument();
    expect(await card("t02")).toHaveClass("flash");
  });
});

describe("the views", () => {
  it("is a segmented control whose marker follows the pressed button", async () => {
    open("/kanban/kairos");
    const views = await screen.findByRole("group", { name: kanban.views.label });
    const button = (name: string) => within(views).getByRole("button", { name });
    const at = () => (views.querySelector(".marker") as HTMLElement).style.getPropertyValue("--at");
    expect(button(kanban.views.board)).toHaveAttribute("aria-pressed", "true");
    expect(at()).toBe("0");
    fireEvent.click(button(kanban.views.agents));
    expect(button(kanban.views.agents)).toHaveAttribute("aria-pressed", "true");
    expect(button(kanban.views.board)).toHaveAttribute("aria-pressed", "false");
    expect(at()).toBe("2");
  });

  it("shows a cut title of the table in a tooltip, and a dash for nobody", async () => {
    open(
      "/kanban/kairos?view=table",
      boardRoutes({ tasks: [task({ id: "x1", title: LONG_TITLE })] }),
    );
    const link = await screen.findByRole("link", { name: LONG_TITLE });
    expect(link).not.toHaveAttribute("title");
    const row = within(link.closest("tr") as HTMLElement);
    expect(row.queryByText(kanban.unassigned)).not.toBeInTheDocument();
    // Assignee, criteria, labels and due date: nothing in any of them.
    expect(row.getAllByText(messages.noValue)).toHaveLength(4);
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.spyOn(HTMLElement.prototype, "scrollWidth", "get").mockReturnValue(300);
    fireEvent.pointerEnter(link);
    act(() => vi.advanceTimersByTime(500));
    expect(screen.getByRole("tooltip")).toHaveTextContent(LONG_TITLE);
  });
});

it("draws one dot per task on a project, for the eye only", async () => {
  open("/kanban");
  const kairos = await screen.findByRole("region", { name: "Kairos" });
  await waitFor(() => expect(kairos.querySelectorAll(".taskdots .sd")).toHaveLength(7));
  expect(kairos.querySelector(".taskdots")).toHaveAttribute("aria-hidden", "true");
});

it("marks the first field the server refused and gives it the focus", async () => {
  open("/kanban/kairos", {
    "POST /api/tasks": {
      status: 422,
      json: {
        code: "invalid_request",
        message: "Not valid.",
        errors: [{ loc: ["body", "description"] }, { loc: ["body", "title"] }],
      },
    },
  });
  fireEvent.click(await screen.findByRole("button", { name: kanban.newTask }));
  const dialog = within(screen.getByRole("dialog"));
  const title = dialog.getByLabelText(kanban.taskTitle);
  fireEvent.change(title, { target: { value: "x" } });
  await act(async () => fireEvent.click(dialog.getByRole("button", { name: kanban.create })));
  expect(await dialog.findByRole("alert")).toHaveClass("error");
  expect(title).toBeInvalid();
  expect(title).toHaveFocus();
  expect(dialog.getByLabelText(kanban.type)).toBeValid();
});

it("says that a task was created", async () => {
  open("/kanban/kairos", { "POST /api/tasks": { json: task({ id: "n1", title: "New one" }) } });
  fireEvent.click(await screen.findByRole("button", { name: kanban.newTask }));
  const dialog = within(screen.getByRole("dialog"));
  fireEvent.change(dialog.getByLabelText(kanban.taskTitle), { target: { value: "New one" } });
  await act(async () => fireEvent.click(dialog.getByRole("button", { name: kanban.create })));
  expect(await screen.findByText(kanban.created("n1"))).toBeInTheDocument();
});
