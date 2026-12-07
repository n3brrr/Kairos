import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { messages } from "../../messages";
import { task } from "../../test/board";
import { type Open, open } from "./fixtures";

const words = messages.task.assigning;

const FREE = task({ id: "t08", title: "Rate-limit the token endpoint", status: "ready" });
const CARRIED = { ...FREE, assignee: "a1" };

const posts = (fetched: ReturnType<typeof open>["fetched"]) =>
  fetched.calls.filter((call) => call.method === "POST");
const page = (setup: Open = {}) => open({ tasks: [FREE], ...setup });

describe("the assignee of a ready task", () => {
  it("is chosen among the agents, never the orchestrator", async () => {
    const { fetched } = page({ routes: { "POST /api/tasks/t08/assign": { json: CARRIED } } });
    const select = await screen.findByRole("combobox", { name: words.field });
    expect(within(select).queryByRole("option", { name: "o1" })).not.toBeInTheDocument();
    const button = screen.getByRole("button", { name: words.assign });
    expect(button).toBeDisabled();

    await userEvent.selectOptions(select, "a1");
    await userEvent.click(button);

    await waitFor(() => expect(posts(fetched)).toHaveLength(1));
    expect(await (posts(fetched)[0] as Request).json()).toEqual({ agent_id: "a1" });
  });

  it("says why when the server refuses", async () => {
    page({
      routes: {
        "POST /api/tasks/t08/assign": {
          status: 409,
          json: { code: "out_of_scope", message: "The task is outside the agent's scope." },
        },
      },
    });
    await userEvent.selectOptions(await screen.findByRole("combobox", { name: words.field }), "a1");
    await userEvent.click(screen.getByRole("button", { name: words.assign }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "The task is outside the agent's scope.",
    );
  });

  it("is removed only with a reason", async () => {
    const { fetched } = page({
      tasks: [CARRIED],
      routes: { "POST /api/tasks/t08/unassign": { json: FREE } },
    });
    await userEvent.click(await screen.findByRole("button", { name: words.remove }));
    const dialog = await screen.findByRole("dialog");
    const confirm = within(dialog).getByRole("button", { name: words.removeConfirm });
    expect(confirm).toBeDisabled();

    await userEvent.type(within(dialog).getByRole("textbox"), "  Wrong agent  ");
    await userEvent.click(confirm);

    await waitFor(() => expect(posts(fetched)).toHaveLength(1));
    expect(await (posts(fetched)[0] as Request).json()).toEqual({ reason: "Wrong agent" });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("says there is no agent instead of showing an empty list", async () => {
    page({ routes: { "GET /api/agents": { json: [] } } });
    expect(await screen.findByText(words.noAgents)).toBeInTheDocument();
    expect(screen.queryByRole("combobox", { name: words.field })).not.toBeInTheDocument();
  });

  it("says so when the agents cannot be read", async () => {
    page({
      routes: { "GET /api/agents": { status: 500, json: { code: "boom", message: "Boom." } } },
    });
    expect(await screen.findByText(words.unread, {}, { timeout: 5000 })).toBeInTheDocument();
    expect(screen.queryByRole("combobox", { name: words.field })).not.toBeInTheDocument();
  });
});

describe("the assignee of a task that is not ready", () => {
  it("is only shown", async () => {
    page({ tasks: [{ ...CARRIED, status: "in_progress" }] });
    const properties = await screen.findByRole("region", { name: messages.task.properties });
    expect(within(properties).getByText("a1")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: words.remove })).not.toBeInTheDocument();
    expect(screen.queryByRole("combobox", { name: words.field })).not.toBeInTheDocument();
  });
});
