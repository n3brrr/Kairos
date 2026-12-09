import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { messages } from "../../messages";
import { APPROVALS, task } from "../../test/board";
import { BLOCKED, BLOCKER, FULL, open } from "./fixtures";

const { task: words, statuses } = messages;
const act = messages.dashboard.needs.act;

const page = async () => within(await screen.findByRole("main"));
const posts = (fetched: ReturnType<typeof open>["fetched"]) =>
  fetched.calls.filter((call) => call.method === "POST");

const [delivery, cancellation] = APPROVALS as [
  (typeof APPROVALS)[number],
  (typeof APPROVALS)[number],
];

describe("the page", () => {
  it("shows the way here, the title with its id and type, and every property", async () => {
    open();
    const main = await page();
    expect(
      await main.findByRole("heading", { level: 1, name: "Rate-limit the token endpoint" }),
    ).toBeInTheDocument();
    const crumbs = main.getByRole("navigation", { name: messages.shell.breadcrumb });
    expect(within(crumbs).getByRole("link", { name: "Kairos" })).toHaveAttribute(
      "href",
      "/kanban/kairos",
    );
    expect(within(crumbs).getByText("t08")).toHaveAttribute("aria-current", "page");
    expect(main.getByRole("link", { name: words.back })).toHaveAttribute("href", "/kanban/kairos");
    expect(main.getByText("t08 · Feature")).toBeInTheDocument();
    const props = within(main.getByRole("region", { name: words.properties }));
    expect(props.getByText(statuses.in_review)).toBeInTheDocument();
    expect(props.getByText("P1")).toBeInTheDocument();
    expect(props.getByText("a1")).toBeInTheDocument();
    // The epics are read when this page opens, not by the sidebar before it.
    expect(await props.findByRole("link", { name: "Owner UI" })).toHaveAttribute(
      "href",
      "/kanban/kairos?epic=ui",
    );
    expect(props.getByText("slice-5")).toBeInTheDocument();
    expect(props.getByText("Started 2 Dec · Due 5 Dec")).toBeInTheDocument();
    expect(props.getByRole("link", { name: /Document the cookie/ })).toHaveAttribute(
      "href",
      "/kanban/kairos/tasks/t11",
    );
    expect(props.getByRole("link", { name: /Fix the login loop/ })).toHaveAttribute(
      "href",
      "/kanban/kairos/tasks/t06",
    );
    expect(main.getByText("Slow down guessing of tokens.")).toBeInTheDocument();
    expect(main.getByText("All criteria have evidence.")).toBeInTheDocument();
  });

  it("puts the epic tree in the page's right column, not in the sidebar", async () => {
    open();
    const main = await page();
    const tree = await main.findByRole("region", { name: words.epics.title });
    expect(within(tree).getByText("Owner UI")).toBeInTheDocument();
    expect(tree.closest("aside")).toBeNull();
    expect(tree.closest(".task-side")).not.toBeNull();
  });

  it("counts the criteria met and shows each one's evidence, or says there is none", async () => {
    open();
    const criteria = within(await screen.findByRole("region", { name: words.criteria }));
    expect(criteria.getByText(words.criteriaMet(1, 2))).toBeInTheDocument();
    expect(criteria.getByText("pnpm e2e passed")).toBeInTheDocument();
    expect(criteria.getByRole("img", { name: words.met })).toBeInTheDocument();
    expect(criteria.getByRole("img", { name: words.notMet })).toBeInTheDocument();
    expect(criteria.getByText(words.noEvidence)).toBeInTheDocument();
    const subtasks = within(screen.getByRole("region", { name: words.subtasks }));
    expect(subtasks.getByText("Fields")).toBeInTheDocument();
    expect(subtasks.getByText(words.subtaskStatuses.in_review)).toBeInTheDocument();
  });

  it("says so where a section has nothing, and omits what a task never had", async () => {
    open({
      tasks: [task({ id: "t08", title: "Bare" })],
    });
    const main = await page();
    expect(await main.findByText(words.noDescription)).toBeInTheDocument();
    expect(main.getByText(words.noCriteria)).toBeInTheDocument();
    expect(main.getByText(words.noSubtasks)).toBeInTheDocument();
    expect(main.getByText(words.noDates)).toBeInTheDocument();
    expect(main.getByText(words.unassigned)).toBeInTheDocument();
    expect(main.queryByRole("region", { name: words.deliverySummary })).not.toBeInTheDocument();
    expect(main.queryByRole("region", { name: words.request })).not.toBeInTheDocument();
  });

  it("does not find an unknown task, or one of another project, and not while loading", async () => {
    open({ path: "/kanban/kairos/tasks/nope" });
    expect(screen.queryByText(messages.notFound)).not.toBeInTheDocument();
    expect(await screen.findByText(messages.notFound)).toBeInTheDocument();
  });

  it("does not find a task under another project's address", async () => {
    open({ path: "/kanban/lab/tasks/t08" });
    expect(await screen.findByText(messages.notFound)).toBeInTheDocument();
  });

  it("shows what an agent wrote as text: a script link is not a link, markup is literal", async () => {
    const hostile = task({
      id: "t08",
      title: "<img src=x onerror=alert(1)>",
      description: "<b>bold</b>",
      criteria: [
        {
          id: "c1",
          text: "<i>x</i>",
          evidence: [
            { kind: "link", content: "javascript:alert(1)", added_by: "a1" },
            { kind: "link", content: "https://example.com/proof", added_by: "a1" },
            { kind: "link", content: "http:", added_by: "a1" },
          ],
        },
      ],
    });
    const { container } = open({ tasks: [hostile] });
    const main = await page();
    expect(await main.findByText("javascript:alert(1)")).toBeInTheDocument();
    expect(main.getByText("javascript:alert(1)").closest("a")).toBeNull();
    const web = main.getByRole("link", { name: /example\.com/ });
    expect(web).toHaveAttribute("target", "_blank");
    expect(web).toHaveAttribute("rel", "noreferrer noopener");
    expect(main.getByText("http:").closest("a")).toBeNull();
    expect(main.getByText("<b>bold</b>")).toBeInTheDocument();
    expect(container.querySelector("img, b, i")).toBeNull();
  });
});

describe("a request waiting for the owner", () => {
  const delivered = { ...delivery, requested_at: new Date().toISOString() };

  it("asks to approve a delivery, with the agent's words, and approves once on a double click", async () => {
    const { fetched } = open({
      approvals: [delivered],
      routes: { "POST /api/approvals/t08/resolve": { json: {} } },
    });
    const banner = within(await screen.findByRole("region", { name: words.request }));
    expect(banner.getByText(words.deliveryAsk("a1"))).toBeInTheDocument();
    expect(banner.getByText(/All criteria have evidence\./)).toBeInTheDocument();
    const approve = banner.getByRole("button", { name: words.approve });
    await userEvent.dblClick(approve);
    await waitFor(() => expect(posts(fetched)).toHaveLength(1));
    expect(await (posts(fetched)[0] as Request).json()).toEqual({ approve: true });
  });

  it("sends the delivery back with the owner's note", async () => {
    const { fetched } = open({
      approvals: [delivered],
      routes: { "POST /api/approvals/t08/resolve": { json: {} } },
    });
    const banner = within(await screen.findByRole("region", { name: words.request }));
    await userEvent.click(banner.getByRole("button", { name: words.requestChanges }));
    const dialog = within(await screen.findByRole("dialog"));
    await userEvent.type(dialog.getByRole("textbox"), "Add the screenshot");
    await userEvent.click(dialog.getByRole("button", { name: words.changesConfirm }));
    await waitFor(() => expect(posts(fetched)).toHaveLength(1));
    expect(await (posts(fetched)[0] as Request).json()).toEqual({
      approve: false,
      note: "Add the screenshot",
    });
  });

  it("asks twice before it approves a cancellation, naming who stops waiting", async () => {
    const { fetched } = open({
      tasks: [{ ...FULL, status: "in_progress" }, BLOCKED, BLOCKER],
      approvals: [{ ...cancellation, task_id: "t08", requested_at: new Date().toISOString() }],
      routes: { "POST /api/approvals/t08/resolve": { json: {} } },
    });
    const banner = within(await screen.findByRole("region", { name: words.request }));
    expect(banner.getByText(words.cancellationAsk("a1"))).toBeInTheDocument();
    await userEvent.click(banner.getByRole("button", { name: words.approveCancel }));
    const dialog = within(await screen.findByRole("dialog"));
    expect(dialog.getByText(act.unblocked("t11"))).toBeInTheDocument();
    expect(posts(fetched)).toHaveLength(0);
    await new Promise((resolve) => setTimeout(resolve, 520));
    await userEvent.click(dialog.getByRole("button", { name: act.approveCancel }));
    await waitFor(() => expect(posts(fetched)).toHaveLength(1));
    expect(await (posts(fetched)[0] as Request).json()).toEqual({ approve: true });
  });

  it("shows the server's refusal beside the buttons and leaves the request", async () => {
    open({
      approvals: [delivered],
      routes: {
        "POST /api/approvals/t08/resolve": {
          status: 409,
          json: { code: "gate_failed", message: "A criterion has no evidence.", gates: [] },
        },
      },
    });
    const banner = within(await screen.findByRole("region", { name: words.request }));
    await userEvent.click(banner.getByRole("button", { name: words.approve }));
    expect(await banner.findByRole("alert")).toHaveTextContent(
      act.notApproved("A criterion has no evidence."),
    );
    expect(banner.getByRole("button", { name: words.approve })).toBeInTheDocument();
  });
});

describe("the menu", () => {
  const menu = async () => {
    await userEvent.click(await screen.findByRole("button", { name: words.more }));
    return within(screen.getByRole("menu"));
  };

  it("moves the task to another status through the board's own door", async () => {
    const { fetched } = open({
      routes: { "POST /api/tasks/t08/move": { json: { ...FULL, status: "done" } } },
    });
    await userEvent.click(
      (await menu()).getByRole("menuitem", { name: words.moveToStatus("done") }),
    );
    await waitFor(() => expect(posts(fetched)).toHaveLength(1));
    expect(await (posts(fetched)[0] as Request).json()).toMatchObject({ to: "done" });
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });

  it("does not offer the status the task is in", async () => {
    open();
    const items = await menu();
    expect(items.queryByRole("menuitem", { name: words.moveToStatus("in_review") })).toBeNull();
    expect(items.getByRole("menuitem", { name: words.cancelTask })).toBeInTheDocument();
  });

  it("shows the refusal at the foot, as the board does", async () => {
    open({
      routes: {
        "POST /api/tasks/t08/move": {
          status: 409,
          json: { code: "not_permitted", message: "Not so fast.", gates: [] },
        },
      },
    });
    await userEvent.click(
      (await menu()).getByRole("menuitem", { name: words.moveToStatus("done") }),
    );
    expect(await screen.findByRole("alert")).toHaveTextContent("Not so fast.");
  });

  it("cancels the task after asking, with the reason if one is given", async () => {
    const { fetched } = open({
      routes: { "POST /api/tasks/t08/move": { json: { ...FULL, status: "cancelled" } } },
    });
    await userEvent.click((await menu()).getByRole("menuitem", { name: words.cancelTask }));
    const dialog = within(await screen.findByRole("dialog"));
    expect(posts(fetched)).toHaveLength(0);
    await userEvent.type(dialog.getByRole("textbox"), "No longer needed");
    await userEvent.click(dialog.getByRole("button", { name: words.cancelConfirm }));
    await waitFor(() => expect(posts(fetched)).toHaveLength(1));
    expect(await (posts(fetched)[0] as Request).json()).toMatchObject({
      to: "cancelled",
      reason: "No longer needed",
    });
  });
});

it("keeps the lines of a command's output and of a description", async () => {
  const lines = task({
    id: "t08",
    title: "Lines",
    description: "one\ntwo",
    criteria: [
      {
        id: "c1",
        text: "x",
        evidence: [{ kind: "command_output", content: "ok 1\nok 2", added_by: "a1" }],
      },
    ],
  });
  const { container } = open({ tasks: [lines] });
  await screen.findByRole("heading", { level: 1, name: "Lines" });
  expect(container.querySelector("pre")?.textContent).toBe("ok 1\nok 2");
  expect(screen.getByText(/^one/)).toHaveClass("prose");
});
