import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { POLL_MS } from "../../api/queries";
import { messages } from "../../messages";
import { APPROVALS, boardRoutes, PROPOSALS, task } from "../../test/board";
import { mockFetch } from "../../test/mockFetch";
import { renderApp, SESSION } from "../../test/renderApp";

const { dashboard } = messages;
const words = dashboard.needs;
const more = words.details;

const [delivery, cancellation] = APPROVALS as [
  (typeof APPROVALS)[number],
  (typeof APPROVALS)[number],
];
const [proposal] = PROPOSALS as [(typeof PROPOSALS)[number]];

const LONG = "word ".repeat(2000).trim();
const rate = task({
  id: "t08",
  title: "Rate limit",
  status: "in_review",
  description: "Limit the endpoint.\nTwo lines.",
  delivery_summary: LONG,
  working_notes: "",
  criteria: [
    {
      id: "c1",
      text: "Sixth is refused",
      evidence: [
        { kind: "command_output", content: "214 passed", added_by: "a1" },
        { kind: "link", content: "<img src=x onerror=alert(1)>", added_by: "a2" },
      ],
    },
    { id: "c2", text: "Header is sent", evidence: [] },
  ],
  subtasks: [{ id: "s1", title: "Write the test", status: "done" }],
});
const loop = task({
  id: "t06",
  title: "Fix the loop",
  status: "in_progress",
  working_notes: "Tried twice.",
});
const waiting = task({ id: "t11", title: "Document", blocked_by: ["t06"] });
const BOARD = {
  tasks: [rate, loop, waiting],
  approvals: [delivery, cancellation],
  proposals: [proposal],
};

function open(board: Parameters<typeof boardRoutes>[0] = BOARD) {
  mockFetch({ "GET /api/session": { json: SESSION }, ...boardRoutes(board) });
  return renderApp("/");
}
const needs = async () => within(await screen.findByRole("region", { name: dashboard.needsYou }));
async function item(title: string) {
  const region = await needs();
  return (await region.findByText(title)).closest("article") as HTMLElement;
}
const toggle = (article: HTMLElement) => within(article).getByRole("button", { name: more.show });
const section = (article: HTMLElement, title: string) =>
  within(article).getByRole("heading", { name: title }).parentElement as HTMLElement;

it("opens a delivery in full, in place of its short quote", async () => {
  const user = userEvent.setup();
  open();
  const article = await item("Rate limit");
  const button = toggle(article);
  expect(button).toHaveAttribute("aria-expanded", "false");
  await user.click(button);
  expect(button).toHaveAttribute("aria-expanded", "true");
  expect(button).toHaveTextContent(more.hide);
  expect(article.querySelector(".req-quote")).toBeNull();
  expect(article.querySelector(".req-evidence.preview")).toBeNull();
  expect(section(article, more.summary)).toHaveTextContent(LONG);
  const criteria = section(article, more.criteria);
  expect(criteria).toHaveTextContent(more.met);
  expect(criteria).toHaveTextContent(more.notMet);
  expect(criteria).toHaveTextContent("command output · a1");
  expect(criteria).toHaveTextContent("<img src=x onerror=alert(1)>");
  expect(criteria.querySelector("img, a")).toBeNull();
  expect(criteria).toHaveTextContent(more.noEvidence);
  expect(section(article, more.description)).toHaveTextContent("Limit the endpoint.");
  expect(section(article, more.subtasks)).toHaveTextContent(`Write the test`);
  expect(section(article, more.subtasks)).toHaveTextContent(messages.statuses.done);
  expect(section(article, more.notes)).toHaveTextContent(more.none);
});

it("opens a cancellation with what changes if it is approved", async () => {
  const user = userEvent.setup();
  open();
  const article = await item("Fix the loop");
  await user.click(toggle(article));
  expect(section(article, more.why)).toHaveTextContent("Already fixed upstream.");
  const changes = section(article, more.changes);
  expect(changes).toHaveTextContent(more.cancels("t06", 1));
  expect(changes).toHaveTextContent("t11");
  expect(changes).toHaveTextContent("Document");
  expect(section(article, more.notes)).toHaveTextContent("Tried twice.");
  expect(within(article).queryByRole("heading", { name: more.subtasks })).not.toBeInTheDocument();
});

it("opens a project with the whole summary and every file", async () => {
  const user = userEvent.setup();
  open();
  const article = await item(words.openProject("Sandbox"));
  await user.click(toggle(article));
  const wants = section(article, more.wants);
  expect(wants).toHaveTextContent(more.opens("Sandbox", "Research"));
  expect(wants).toHaveTextContent("A scratch project to try ideas.");
  expect(section(article, more.files)).toHaveTextContent("docs/superpowers/specs/sandbox.md");
});

it("keeps several open, from the keyboard, and closes only the one asked", async () => {
  const user = userEvent.setup();
  open();
  const first = await item("Rate limit");
  const second = await item("Fix the loop");
  toggle(first).focus();
  await user.keyboard("{Enter}");
  toggle(second).focus();
  await user.keyboard("{Enter}");
  expect(within(first).getByRole("heading", { name: more.summary })).toBeInTheDocument();
  expect(within(second).getByRole("heading", { name: more.why })).toBeInTheDocument();
  await user.keyboard("{Enter}");
  expect(within(second).queryByRole("heading", { name: more.why })).not.toBeInTheDocument();
  expect(within(first).getByRole("heading", { name: more.summary })).toBeInTheDocument();
});

it("stays open across a poll and shows the new text", async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  try {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    open();
    const article = await item("Rate limit");
    await user.click(toggle(article));
    mockFetch({
      "GET /api/session": { json: SESSION },
      ...boardRoutes({
        ...BOARD,
        tasks: [{ ...rate, delivery_summary: "Rewritten." }, loop, waiting],
      }),
    });
    await vi.advanceTimersByTimeAsync(POLL_MS);
    await waitFor(() => expect(section(article, more.summary)).toHaveTextContent("Rewritten."));
  } finally {
    vi.useRealTimers();
  }
});

it("shows the reason and says None where the task is not in the list", async () => {
  const user = userEvent.setup();
  open({ tasks: [], approvals: [delivery], proposals: [] });
  const article = await item("t08");
  await user.click(toggle(article));
  expect(section(article, more.summary)).toHaveTextContent("All criteria have evidence.");
  expect(section(article, more.criteria)).toHaveTextContent(more.none);
  expect(section(article, more.description)).toHaveTextContent(more.none);
});
