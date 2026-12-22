import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { POLL_MS } from "../../api/queries";
import { messages } from "../../messages";
import { task } from "../../test/board";
import { event, FULL, open } from "./fixtures";

const { task: words } = messages;

const patches = (fetched: ReturnType<typeof open>["fetched"]) =>
  fetched.calls.filter((call) => call.method === "PATCH");
const posts = (fetched: ReturnType<typeof open>["fetched"]) =>
  fetched.calls.filter((call) => call.method === "POST");
const edit = async (field: string) =>
  userEvent.click(await screen.findByRole("button", { name: words.edit(field) }));

describe("editing in place", () => {
  it("sends only the title when only the title was edited", async () => {
    const { fetched } = open({
      routes: { "PATCH /api/tasks/t08": { json: { ...FULL, title: "A better title" } } },
    });
    await edit(words.titleLabel);
    const box = await screen.findByRole("textbox", { name: words.titleLabel });
    await userEvent.clear(box);
    await userEvent.type(box, "A better title");
    await userEvent.click(screen.getByRole("button", { name: words.save }));
    await waitFor(() => expect(patches(fetched)).toHaveLength(1));
    expect(await (patches(fetched)[0] as Request).json()).toEqual({ title: "A better title" });
    await waitFor(() =>
      expect(screen.queryByRole("textbox", { name: words.titleLabel })).not.toBeInTheDocument(),
    );
  });

  it("sends nothing when the value did not change", async () => {
    const { fetched } = open();
    await edit(words.keys.priority);
    await userEvent.click(await screen.findByRole("button", { name: words.save }));
    await waitFor(() =>
      expect(screen.queryByRole("combobox", { name: words.keys.priority })).not.toBeInTheDocument(),
    );
    expect(patches(fetched)).toHaveLength(0);
  });

  it("sends the priority, the labels cut at commas, and nothing else", async () => {
    const { fetched } = open({ routes: { "PATCH /api/tasks/t08": { json: FULL } } });
    await edit(words.keys.priority);
    await userEvent.selectOptions(
      await screen.findByRole("combobox", { name: words.keys.priority }),
      "P0",
    );
    await userEvent.click(screen.getByRole("button", { name: words.save }));
    await waitFor(() => expect(patches(fetched)).toHaveLength(1));
    expect(await (patches(fetched)[0] as Request).json()).toEqual({ priority: "P0" });

    await edit(words.keys.labels);
    const box = await screen.findByRole("textbox", { name: words.keys.labels });
    await userEvent.clear(box);
    await userEvent.type(box, " one, two ,, three ");
    await userEvent.click(screen.getByRole("button", { name: words.save }));
    await waitFor(() => expect(patches(fetched)).toHaveLength(2));
    expect(await (patches(fetched)[1] as Request).json()).toEqual({
      labels: ["one", "two", "three"],
    });
  });

  it("clears a date by sending null for it alone", async () => {
    const { fetched } = open({ routes: { "PATCH /api/tasks/t08": { json: FULL } } });
    await edit(words.keys.dates);
    await userEvent.clear(await screen.findByLabelText(words.dueField));
    await userEvent.click(screen.getByRole("button", { name: words.save }));
    await waitFor(() => expect(patches(fetched)).toHaveLength(1));
    expect(await (patches(fetched)[0] as Request).json()).toEqual({ due_date: null });
  });

  it("keeps the draft and says why when the server refuses", async () => {
    open({
      routes: {
        "PATCH /api/tasks/t08": {
          status: 422,
          json: { code: "empty_text", message: "A task needs a title.", gates: [] },
        },
      },
    });
    await edit(words.titleLabel);
    const box = await screen.findByRole("textbox", { name: words.titleLabel });
    await userEvent.clear(box);
    await userEvent.type(box, "x");
    await userEvent.click(screen.getByRole("button", { name: words.save }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      words.notSaved("A task needs a title."),
    );
    expect(screen.getByRole("textbox", { name: words.titleLabel })).toHaveValue("x");
  });

  it("leaves without saving on Escape and on Cancel", async () => {
    const { fetched } = open();
    await edit(words.titleLabel);
    const box = await screen.findByRole("textbox", { name: words.titleLabel });
    await userEvent.type(box, "{Escape}");
    expect(screen.queryByRole("textbox", { name: words.titleLabel })).not.toBeInTheDocument();
    await edit(words.descriptionLabel);
    await userEvent.click(await screen.findByRole("button", { name: words.cancel }));
    expect(screen.queryByRole("textbox", { name: words.descriptionLabel })).not.toBeInTheDocument();
    expect(patches(fetched)).toHaveLength(0);
  });

  it("does not overwrite the draft when an agent changes the task, but shows its other changes", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let reads = 0;
    open({
      routes: {
        "GET /api/tasks": () => {
          reads += 1;
          const changed = reads > 1;
          return {
            json: [
              task({
                ...FULL,
                title: changed ? "Renamed by an agent" : FULL.title,
                description: changed ? "A new description." : FULL.description,
              }),
            ],
          };
        },
      },
    });
    await edit(words.titleLabel);
    const box = await screen.findByRole("textbox", { name: words.titleLabel });
    await userEvent.clear(box);
    await userEvent.type(box, "My own words");
    await act(() => vi.advanceTimersByTimeAsync(POLL_MS));
    expect(await screen.findByText("A new description.")).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: words.titleLabel })).toHaveValue("My own words");
  });
});

it("does not undo an agent's change when Save is pressed without typing", async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  let reads = 0;
  const { fetched } = open({
    routes: {
      "GET /api/tasks": () => {
        reads += 1;
        return { json: [task({ ...FULL, title: reads > 1 ? "Renamed by an agent" : FULL.title })] };
      },
    },
  });
  await edit(words.titleLabel);
  await screen.findByRole("textbox", { name: words.titleLabel });
  await act(() => vi.advanceTimersByTimeAsync(POLL_MS));
  await userEvent.click(screen.getByRole("button", { name: words.save }));
  await waitFor(() =>
    expect(screen.queryByRole("textbox", { name: words.titleLabel })).not.toBeInTheDocument(),
  );
  expect(patches(fetched)).toHaveLength(0);
  expect(await screen.findByRole("heading", { level: 1 })).toHaveTextContent("Renamed by an agent");
});

describe("comments", () => {
  const SAID = [
    { author: "owner", text: "Keep it a document.", at: new Date().toISOString() },
    { author: "a1", text: "Ready for review.", at: new Date().toISOString() },
  ];

  it("lists them oldest first, the owner as You", async () => {
    open({ comments: SAID });
    const section = within(await screen.findByRole("region", { name: words.comments.title }));
    const items = await section.findAllByRole("listitem");
    expect(items[0]).toHaveTextContent(words.comments.you);
    expect(items[0]).toHaveTextContent("just now");
    expect(items[0]).toHaveTextContent("Keep it a document.");
    expect(items[1]).toHaveTextContent("a1");
  });

  it("does not send a blank comment, and sends one and clears the field", async () => {
    const { fetched } = open({
      routes: { "POST /api/tasks/t08/comments": { json: FULL } },
    });
    const box = await screen.findByRole("textbox", { name: words.comments.field });
    const send = screen.getByRole("button", { name: words.comments.submit });
    expect(send).toBeDisabled();
    await userEvent.type(box, "   ");
    expect(send).toBeDisabled();
    await userEvent.type(box, "Looks good");
    await userEvent.click(send);
    await waitFor(() => expect(posts(fetched)).toHaveLength(1));
    expect(await (posts(fetched)[0] as Request).json()).toEqual({ text: "Looks good" });
    await waitFor(() => expect(box).toHaveValue(""));
  });

  it("keeps the words when the comment is refused", async () => {
    open({
      routes: {
        "POST /api/tasks/t08/comments": {
          status: 422,
          json: { code: "empty_text", message: "Too long.", gates: [] },
        },
      },
    });
    const box = await screen.findByRole("textbox", { name: words.comments.field });
    await userEvent.type(box, "My comment");
    await userEvent.click(screen.getByRole("button", { name: words.comments.submit }));
    expect(await screen.findByRole("alert")).toHaveTextContent(words.comments.failed("Too long."));
    expect(box).toHaveValue("My comment");
  });
});

describe("the history", () => {
  const history = async () =>
    within(await screen.findByRole("complementary", { name: words.history.title }));

  it("lists the newest event first with its number, short hash and age", async () => {
    open({
      events: [
        event(1, { type: "item_created", payload: {} }),
        event(3, { via: "helper", payload: { from: "ready", to: "in_progress" } }),
        event(2, { actor_kind: "owner", actor_id: "owner", type: "comment_added", payload: {} }),
      ],
    });
    const aside = await history();
    const items = await aside.findAllByRole("listitem");
    expect(items.map((item) => item.querySelector(".event-text")?.textContent)).toEqual([
      "a1 via helper moved it to In progress",
      "You commented",
      "a1 created it",
    ]);
    expect(items[0]).toHaveTextContent(words.history.stamp(3, "0003…ab"));
    expect(items[0]).toHaveTextContent("just now");
    // A move is marked with the shape of the status it reached.
    expect(items[0]?.querySelector(".sd")).toHaveClass("in_progress");
    expect(aside.getByText(words.history.note)).toBeInTheDocument();
  });

  it("says the chain is verified", async () => {
    open();
    expect(await (await history()).findByText(words.history.verified)).toBeInTheDocument();
  });

  it("says where the chain is broken", async () => {
    open({ check: { ok: false, checked: 3, broken_at: 4 } });
    expect(await (await history()).findByRole("alert")).toHaveTextContent(words.history.broken(4));
  });

  it("claims nothing when the check cannot be read", async () => {
    open({ routes: { "GET /api/history/verify": { status: 500, text: "boom" } } });
    const aside = await history();
    await aside.findAllByRole("listitem");
    expect(aside.queryByText(words.history.verified)).not.toBeInTheDocument();
    expect(aside.queryByRole("alert")).not.toBeInTheDocument();
  });
});

describe("the epic tree", () => {
  it("lists the project's epics and their tasks, marking this one", async () => {
    open();
    const tree = within(await screen.findByRole("region", { name: words.epics.title }));
    expect(tree.getByText("Owner UI")).toBeInTheDocument();
    expect(tree.getByRole("link", { name: /Rate-limit the token endpoint/ })).toHaveAttribute(
      "aria-current",
      "page",
    );
  });

  it("marks nothing for a task with no epic", async () => {
    open({
      tasks: [
        task({ id: "t08", title: "Loose" }),
        task({ id: "t20", title: "In it", parent_id: "ui" }),
      ],
    });
    const tree = within(await screen.findByRole("region", { name: words.epics.title }));
    expect(tree.getByRole("link", { name: /In it/ })).not.toHaveAttribute("aria-current");
    expect(tree.queryByRole("link", { name: /Loose/ })).not.toBeInTheDocument();
  });
});
