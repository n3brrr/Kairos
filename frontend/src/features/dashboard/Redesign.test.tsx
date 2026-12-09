import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, vi } from "vitest";
import { messages } from "../../messages";
import { APPROVALS, boardRoutes, task } from "../../test/board";
import { mockFetch, type Reply } from "../../test/mockFetch";
import { renderApp, SESSION } from "../../test/renderApp";

const { dashboard } = messages;
const act = dashboard.needs.act;

const [delivery, cancellation] = APPROVALS as [
  (typeof APPROVALS)[number],
  (typeof APPROVALS)[number],
];
const rate = task({ id: "t08", title: "Rate limit", status: "in_review" });
const loop = task({ id: "t06", title: "Fix the loop", status: "in_progress" });
const waiting = task({ id: "t11", title: "Document", blocked_by: ["t06"] });
const finished = task({ id: "t09", title: "Shipped", status: "done" });
const BOARD = {
  tasks: [rate, loop, waiting, finished],
  approvals: [delivery, cancellation],
  proposals: [],
};

function open(routes: Parameters<typeof mockFetch>[0] = {}) {
  const fetched = mockFetch({
    "GET /api/session": { json: SESSION },
    ...boardRoutes(BOARD),
    ...routes,
  });
  renderApp("/");
  return fetched;
}
const region = async (name: string) => within(await screen.findByRole("region", { name }));
const ok: Reply = { json: {} };

const animate = vi.fn(() => ({}) as Animation);
function reduceMotion(reduce: boolean) {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: reduce && query.includes("reduce"),
    media: query,
  }));
}
afterEach(() => {
  vi.unstubAllGlobals();
  animate.mockClear();
});
function watchBursts() {
  Object.defineProperty(Element.prototype, "animate", { value: animate, configurable: true });
}
afterEach(() => {
  Reflect.deleteProperty(Element.prototype, "animate");
});

describe("the four statistics", () => {
  it("draw their figure with dots, named by the number, and keep their links", async () => {
    open();
    const stats = await region(dashboard.stats.label);
    const stat = (name: string) => within(stats.getByRole("group", { name }));
    expect(await stat(dashboard.stats.waiting).findByRole("img", { name: "2" })).toBeVisible();
    expect(stat(dashboard.stats.waiting).getByRole("link")).toHaveAttribute("href", "#needs");
    expect(await stat(dashboard.stats.running).findByRole("img", { name: "1" })).toBeVisible();
    expect(stat(dashboard.stats.running).getByRole("link")).toHaveAttribute("href", "/agents");
    expect(await stat(dashboard.stats.done).findByRole("img", { name: "1" })).toBeVisible();
  });
});

describe("tasks by status", () => {
  it("is one link per task, grouped by status, and dims the others on a legend entry", async () => {
    open();
    const block = await region(dashboard.tasksByStatus);
    const links = await block.findAllByRole("link");
    expect(links).toHaveLength(4);
    expect(links.map((link) => link.getAttribute("aria-label"))).toContain(
      `t08, Rate limit, ${messages.statuses.in_review}`,
    );
    for (const one of BOARD.tasks) {
      const link = links.find((candidate) =>
        candidate.getAttribute("aria-label")?.startsWith(one.id),
      );
      expect(link).toHaveAttribute("href", `/kanban/${one.project_id}/tasks/${one.id}`);
      expect(link?.closest("[data-status]")).toHaveAttribute("data-status", one.status);
    }
    const groups = [...document.querySelectorAll<HTMLElement>(".taskdots > [data-status]")];
    expect(groups.length).toBeGreaterThan(1);
    expect(groups.some((one) => one.hasAttribute("data-dim"))).toBe(false);
    const entry = block.getByRole("button", { name: new RegExp(messages.statuses.done) });
    await userEvent.setup().hover(entry);
    const dimmed = groups.filter((one) => one.hasAttribute("data-dim"));
    expect(dimmed.length).toBe(groups.length - 1);
    expect(groups.find((one) => !one.hasAttribute("data-dim"))?.dataset.status).toBe("done");
  });
});

describe("recent activity", () => {
  it("is an ordered list", async () => {
    open({
      "GET /api/events": {
        json: [
          {
            seq: 1,
            id: "e1",
            type: "evidence_attached",
            at: new Date().toISOString(),
            actor_kind: "agent",
            actor_id: "a1",
            via: null,
            entity_id: "t08",
            payload: {},
            reason: null,
            hash: "0".repeat(64),
          },
        ],
      },
    });
    const block = await region(dashboard.activity.title);
    expect(await block.findByRole("list")).toHaveProperty("tagName", "OL");
  });
});

describe("a decision", () => {
  const approve = async () => {
    const article = (
      await (
        await region(dashboard.needsYou)
      ).findByRole("link", {
        name: "Rate limit",
      })
    ).closest("article") as HTMLElement;
    return { article, button: within(article).getByRole("button", { name: act.approve }) };
  };

  it("uses the danger button to approve a cancellation, in the list and in the dialog", async () => {
    const user = userEvent.setup();
    open();
    const needs = await region(dashboard.needsYou);
    const button = await needs.findByRole("button", { name: act.approveCancel });
    expect(button).toHaveClass("danger");
    expect(button).not.toHaveClass("primary");
    await user.click(button);
    expect(
      within(screen.getByRole("dialog")).getByRole("button", { name: act.approveCancel }),
    ).toHaveClass("danger");
  });

  it("toasts, bursts and leaves only after the server confirmed", async () => {
    watchBursts();
    reduceMotion(false);
    const user = userEvent.setup();
    let release: (reply: Reply) => void = () => {};
    const held = new Promise<Reply>((done) => {
      release = done;
    });
    open({ "POST /api/approvals/t08/resolve": held });
    const { article, button } = await approve();
    await user.click(button);
    expect(animate).not.toHaveBeenCalled();
    expect(screen.queryByText(act.approved("t08"), { selector: ".toast" })).not.toBeInTheDocument();
    release(ok);
    await waitFor(() => expect(animate).toHaveBeenCalled());
    expect(await screen.findByText(act.approved("t08"), { selector: ".toast" })).toBeVisible();
    await waitFor(() => expect(article).toHaveClass("leave"));
  });

  it("keeps a taken request leaving, and lands the focus, when the refresh is slow", async () => {
    reduceMotion(true);
    const user = userEvent.setup();
    let posted = false;
    let release: () => void = () => {};
    open({
      "POST /api/approvals/t08/resolve": () => {
        posted = true;
        return ok;
      },
      "GET /api/approvals": () =>
        posted
          ? new Promise<Reply>((done) => {
              release = () => done({ json: [cancellation] });
            })
          : { json: [delivery, cancellation] },
    });
    const { article, button } = await approve();
    await user.click(button);
    await screen.findByText(act.approved("t08"), { selector: ".toast" });
    await new Promise((done) => setTimeout(done, 100));
    // Gone from the server's point of view only once the lists say so: it must not come back.
    expect(article).toHaveClass("leave");
    release();
    await waitFor(() => expect(article).not.toBeInTheDocument());
    await waitFor(() => expect(document.activeElement?.id).toBe("req-t06"));
  });

  it("makes no burst with reduced motion, but still toasts", async () => {
    watchBursts();
    reduceMotion(true);
    const user = userEvent.setup();
    open({ "POST /api/approvals/t08/resolve": ok });
    const { button } = await approve();
    await user.click(button);
    expect(await screen.findByText(act.approved("t08"), { selector: ".toast" })).toBeVisible();
    expect(animate).not.toHaveBeenCalled();
  });

  it("shakes a refused decision, shows its message and bursts nothing", async () => {
    watchBursts();
    reduceMotion(false);
    const user = userEvent.setup();
    open({
      "POST /api/approvals/t08/resolve": {
        status: 409,
        json: { code: "gate", message: "A criterion has no evidence.", gates: [] },
      },
    });
    const { article, button } = await approve();
    await user.click(button);
    expect(await within(article).findByRole("alert")).toHaveTextContent(
      "A criterion has no evidence.",
    );
    expect(article).toHaveClass("shake");
    expect(animate).not.toHaveBeenCalled();
    expect(screen.queryByText(act.approved("t08"), { selector: ".toast" })).not.toBeInTheDocument();
    await waitFor(() => expect(article).not.toHaveClass("shake"));
  });
});
