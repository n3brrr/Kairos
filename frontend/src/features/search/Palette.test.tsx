import { act, fireEvent, screen, within } from "@testing-library/react";
import { messages } from "../../messages";
import { boardRoutes } from "../../test/board";
import { mockFetch } from "../../test/mockFetch";
import { NOT_LOGGED, renderApp, SESSION } from "../../test/renderApp";

const { search: words } = messages;

function open(routes: Parameters<typeof mockFetch>[0] = {}) {
  const fetched = mockFetch({ "GET /api/session": { json: SESSION }, ...boardRoutes(), ...routes });
  return { ...renderApp("/kanban"), fetched };
}
const ready = () => screen.findByRole("link", { name: "Kairos" });
const key = () => fireEvent.keyDown(document.body, { key: "k", ctrlKey: true });
const box = () => screen.getByRole("combobox", { name: words.field });
const type = (value: string) => fireEvent.change(box(), { target: { value } });

describe("the search palette", () => {
  it("opens with Ctrl K, keeping the browser's own shortcut away", async () => {
    open();
    await screen.findAllByRole("main");
    expect(key()).toBe(false);
    expect(screen.getByRole("dialog", { name: words.title })).toBeInTheDocument();
    expect(box()).toHaveFocus();
  });

  it("opens from the sidebar button and gives the focus back on Escape", async () => {
    open();
    await screen.findAllByRole("main");
    const button = screen.getByRole("button", { name: new RegExp(`^${words.button}`) });
    button.focus();
    fireEvent.click(button);
    fireEvent.keyDown(box(), { key: "Escape" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(button).toHaveFocus();
  });

  it("goes to the chosen result with the arrows and Enter", async () => {
    // The task's own page opens at the end, and reads its comments and history.
    const { history } = open({
      "GET /api/tasks/t01/comments": { json: [] },
      "GET /api/tasks/t01/history": { json: [] },
      "GET /api/history/verify": { json: { ok: true, checked: 0, broken_at: null } },
    });
    await ready();
    await screen.findByText(messages.kanban.overview(2, 9));
    key();
    type("t0");
    const options = within(screen.getByRole("listbox")).getAllByRole("option");
    expect(options[0]).toHaveAttribute("aria-selected", "true");
    fireEvent.keyDown(box(), { key: "ArrowDown" });
    expect(options[1]).toHaveAttribute("aria-selected", "true");
    fireEvent.keyDown(box(), { key: "ArrowUp" });
    fireEvent.keyDown(box(), { key: "Enter" });
    expect(history?.at(-1)).toBe("/kanban/kairos/tasks/t01");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("opens with what waits for the owner", async () => {
    open();
    await ready();
    await screen.findByText(messages.kanban.overview(2, 9));
    key();
    const options = within(screen.getByRole("listbox")).getAllByRole("option");
    expect(options.map((option) => option.textContent)).toEqual(
      expect.arrayContaining([expect.stringContaining("Rate-limit the token endpoint")]),
    );
    expect(screen.getByText(words.waiting)).toBeInTheDocument();
  });

  it("marks what matched in <mark>", async () => {
    open();
    await ready();
    await screen.findByText(messages.kanban.overview(2, 9));
    key();
    type("dark");
    const option = within(screen.getByRole("listbox")).getAllByRole("option")[0] as HTMLElement;
    expect(option.querySelector("mark")).toHaveTextContent(/^dark$/i);
  });

  it("writes an agent's id once", async () => {
    open();
    await ready();
    await screen.findByText(messages.kanban.overview(2, 9));
    key();
    type("a1");
    const agent = screen.getByRole("option", { name: new RegExp(`^${words.kinds.agent}`) });
    expect(agent.textContent).toBe(`${words.kinds.agent}a1`);
    expect(box()).toHaveClass("field");
  });

  it("stays shut over another dialog, so a draft is not lost", async () => {
    open();
    await ready();
    fireEvent.click(screen.getByRole("link", { name: "Kairos" }));
    const { kanban } = messages;
    fireEvent.click(await screen.findByRole("button", { name: kanban.newTask }));
    expect(key()).toBe(false);
    expect(screen.queryByRole("dialog", { name: words.title })).not.toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: kanban.newTask })).toBeInTheDocument();
  });

  it("says when nothing matches, and asks the server for nothing while typing", async () => {
    const { fetched } = open();
    await ready();
    await screen.findByText(messages.kanban.overview(2, 9));
    key();
    const before = fetched.calls.length;
    type("(.*");
    expect(screen.getByText(words.nothing)).toBeInTheDocument();
    expect(fetched.calls).toHaveLength(before);
  });

  it("leaves only the login when the session ends under it", async () => {
    open();
    await ready();
    key();
    expect(screen.getByRole("dialog", { name: words.title })).toBeInTheDocument();
    const gone = { status: 401, json: NOT_LOGGED };
    mockFetch(Object.fromEntries(Object.keys(boardRoutes()).map((route) => [route, gone])));
    await act(async () => {
      window.dispatchEvent(new Event("visibilitychange"));
    });
    expect(
      await screen.findByLabelText(messages.login.password, undefined, { timeout: 8000 }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  }, 12000);
});
