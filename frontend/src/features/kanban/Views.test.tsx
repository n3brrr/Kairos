import { fireEvent, screen, within } from "@testing-library/react";
import { messages } from "../../messages";
import { boardRoutes, task } from "../../test/board";
import { mockFetch } from "../../test/mockFetch";
import { renderApp, SESSION } from "../../test/renderApp";

const { kanban, statuses } = messages;

function open(path: string, routes: Parameters<typeof mockFetch>[0] = {}) {
  mockFetch({ "GET /api/session": { json: SESSION }, ...boardRoutes(), ...routes });
  return renderApp(path);
}
const main = async () => within(await screen.findByRole("main"));
const card = (name: RegExp) => screen.queryByRole("article", { name });

describe("the toolbar", () => {
  it("offers the three views, and keeps the chosen one in the address", async () => {
    const { history } = open("/kanban/kairos");
    const page = await main();
    const tabs = within(await page.findByRole("navigation", { name: kanban.views.label }));
    expect(tabs.getByRole("link", { name: kanban.views.board })).toHaveAttribute(
      "aria-current",
      "page",
    );
    fireEvent.click(tabs.getByRole("link", { name: kanban.views.table }));
    expect(history?.at(-1)).toBe("/kanban/kairos?view=table");
    expect(await page.findByRole("table")).toBeInTheDocument();
    expect(page.getByText(/^Updated \d+ s ago$/)).toBeInTheDocument();
  });

  it("filters the board, counts the active fields and clears them", async () => {
    const { history } = open("/kanban/kairos");
    const page = await main();
    await page.findByRole("article", { name: /^t02 / });
    fireEvent.click(page.getByRole("button", { name: kanban.filter.button(0) }));
    fireEvent.click(page.getByRole("checkbox", { name: "P0" }));
    expect(history?.at(-1)).toBe("/kanban/kairos?priority=P0");
    expect(card(/^t02 /)).not.toBeInTheDocument();
    expect(card(/^t06 /)).toBeInTheDocument();
    fireEvent.click(page.getByRole("checkbox", { name: statuses.done }));
    expect(page.getByRole("button", { name: kanban.filter.button(2) })).toBeInTheDocument();
    expect(page.getByText(kanban.filter.nothing)).toBeInTheDocument();
    fireEvent.click(page.getAllByRole("button", { name: kanban.filter.clear })[0] as HTMLElement);
    expect(history?.at(-1)).toBe("/kanban/kairos");
    expect(card(/^t02 /)).toBeInTheDocument();
  });

  it("closes the filter with Escape and gives the focus back", async () => {
    open("/kanban/kairos");
    const page = await main();
    const button = await page.findByRole("button", { name: kanban.filter.button(0) });
    fireEvent.click(button);
    fireEvent.keyDown(page.getByRole("checkbox", { name: "P0" }), { key: "Escape" });
    expect(page.queryByRole("checkbox", { name: "P0" })).not.toBeInTheDocument();
    expect(button).toHaveFocus();
  });

  it("keeps the focus in the filter after Clear, so Escape still closes it", async () => {
    open("/kanban/kairos?priority=P0");
    const page = await main();
    const button = await page.findByRole("button", { name: kanban.filter.button(1) });
    fireEvent.click(button);
    fireEvent.click(page.getByRole("button", { name: kanban.filter.clear }));
    expect(button).toHaveFocus();
  });

  it("closes the filter on a press outside it", async () => {
    open("/kanban/kairos");
    const page = await main();
    fireEvent.click(await page.findByRole("button", { name: kanban.filter.button(0) }));
    fireEvent.pointerDown(page.getByRole("checkbox", { name: "P0" }));
    expect(page.getByRole("checkbox", { name: "P0" })).toBeInTheDocument();
    fireEvent.pointerDown(document.body);
    expect(page.queryByRole("checkbox", { name: "P0" })).not.toBeInTheDocument();
  });

  it("reads view, filter and sort back from the address", async () => {
    open("/kanban/kairos?priority=P0&priority=P1&sort=priority");
    const page = await main();
    await page.findByRole("article", { name: /^t06 / });
    expect(page.getByRole("combobox", { name: kanban.sort.label })).toHaveValue("priority");
    expect(page.getByRole("button", { name: kanban.filter.button(1) })).toBeInTheDocument();
    expect(card(/^t11 /)).not.toBeInTheDocument();
  });

  it("sorts the cards of a column", async () => {
    open(
      "/kanban/kairos",
      boardRoutes({
        tasks: [task({ id: "x1", title: "Zed" }), task({ id: "x2", title: "Abc" })],
      }),
    );
    const page = await main();
    await page.findByRole("article", { name: /^x1 / });
    const names = () => page.getAllByRole("article").map((a) => a.getAttribute("aria-label"));
    expect(names()).toEqual(["x1 Zed", "x2 Abc"]);
    fireEvent.change(page.getByRole("combobox", { name: kanban.sort.label }), {
      target: { value: "title" },
    });
    expect(names()).toEqual(["x2 Abc", "x1 Zed"]);
  });
});

describe("the table", () => {
  it("lists the project's tasks with their columns and a link", async () => {
    open("/kanban/kairos?view=table");
    const page = await main();
    const table = within(await page.findByRole("table"));
    const headers = table.getAllByRole("columnheader").map((h) => h.textContent);
    expect(headers).toEqual(Object.values(kanban.table.columns));
    const row = within(table.getByRole("row", { name: /Document the session cookie/ }));
    expect(row.getByRole("link", { name: "Document the session cookie" })).toHaveAttribute(
      "href",
      "/kanban/kairos/tasks/t11",
    );
    expect(row.getByText(statuses.backlog)).toBeInTheDocument();
    expect(row.getByText(kanban.unassigned)).toBeInTheDocument();
  });

  it("sorts by a header, and the same header turns it round", async () => {
    const { history } = open("/kanban/kairos?view=table");
    const page = await main();
    const table = within(await page.findByRole("table"));
    const header = () => table.getByRole("columnheader", { name: kanban.table.columns.title });
    fireEvent.click(within(header()).getByRole("button"));
    expect(history?.at(-1)).toBe("/kanban/kairos?view=table&sort=title");
    expect(header()).toHaveAttribute("aria-sort", "ascending");
    fireEvent.click(within(header()).getByRole("button"));
    expect(header()).toHaveAttribute("aria-sort", "descending");
  });

  it("holds 500 rows inside a panel that scrolls", async () => {
    const many = Array.from({ length: 500 }, (_, n) => task({ id: `m${n}`, title: `Task ${n}` }));
    open("/kanban/kairos?view=table", boardRoutes({ tasks: many }));
    const page = await main();
    const table = await page.findByRole("table");
    expect(within(table).getAllByRole("row")).toHaveLength(501);
    expect(table.parentElement).toHaveClass("table-wrap");
  });
});

describe("by agent", () => {
  it("gives a column to each agent with work, then to the unassigned", async () => {
    open(
      "/kanban/kairos?view=agents",
      boardRoutes({
        tasks: [
          task({ id: "u1", title: "Free" }),
          task({ id: "u2", title: "Gone agent", assignee: "zz", status: "ready" }),
          task({ id: "u3", title: "Mine", assignee: "a1", status: "in_progress" }),
          task({ id: "u4", title: "Dropped", assignee: "a2", status: "cancelled" }),
        ],
      }),
    );
    const page = await main();
    await page.findByRole("article", { name: /^u3 / });
    const columns = page.getAllByRole("region").map((r) => r.getAttribute("aria-label"));
    expect(columns).toEqual(["a1", "zz", kanban.unassigned]);
    expect(card(/^u4 /)).not.toBeInTheDocument();
    expect(page.getByRole("article", { name: /^u3 / })).not.toHaveAttribute("aria-roledescription");
  });

  it("says each card's status, and names the agent only once, over the column", async () => {
    open(
      "/kanban/kairos?view=agents",
      boardRoutes({
        tasks: [task({ id: "u3", title: "Mine", assignee: "a1", status: "in_review" })],
      }),
    );
    const card = within(await screen.findByRole("article", { name: /^u3 / }));
    expect(card.getByText(statuses.in_review)).toBeInTheDocument();
    expect(card.queryByText("a1")).not.toBeInTheDocument();
    const column = screen.getByRole("region", { name: "a1" });
    expect(column.querySelector("header .avatar")).not.toBeNull();
  });

  it("shows cancelled tasks when the status filter names them", async () => {
    open("/kanban/kairos?view=agents&status=cancelled");
    expect(await screen.findByRole("article", { name: /^t10 / })).toBeInTheDocument();
  });
});

describe("real data", () => {
  const done = [..."ABCDEFGHIJKL"].map((letter) =>
    task({ id: `d${letter}`, title: letter, status: "done" }),
  );

  it("keeps the ten newest done cards in sight, whatever the order", async () => {
    open("/kanban/kairos?sort=title&desc=1", boardRoutes({ tasks: done }));
    await screen.findByRole("article", { name: "dL L" });
    const column = within(screen.getByRole("region", { name: statuses.done }));
    const shown = column.getAllByRole("article").map((a) => a.getAttribute("aria-label")?.at(-1));
    expect(shown?.join("")).toBe("LKJIHGFEDC");
    expect(column.getByRole("button", { name: kanban.more(2) })).toBeInTheDocument();
  });

  it.each(["table", "agents"])("says a project with no task is empty (%s)", async (view) => {
    open(`/kanban/kairos?view=${view}`, boardRoutes({ tasks: [] }));
    expect(await screen.findByText(kanban.noTasks)).toBeInTheDocument();
  });

  it("says why By agent is empty when every task is cancelled", async () => {
    open(
      "/kanban/kairos?view=agents",
      boardRoutes({ tasks: [task({ id: "c1", title: "Gone", status: "cancelled" })] }),
    );
    expect(await screen.findByText(kanban.onlyCancelled)).toBeInTheDocument();
  });

  it("takes a type nobody defined, even a hostile one", async () => {
    open("/kanban/kairos?type=__proto__");
    const page = await main();
    await page.findByRole("button", { name: kanban.filter.button(1) });
    await page.findByRole("button", { name: kanban.filter.clear });
    fireEvent.click(page.getByRole("button", { name: kanban.filter.button(1) }));
    expect(page.getByRole("checkbox", { name: "__proto__" })).toBeChecked();
  });
});
