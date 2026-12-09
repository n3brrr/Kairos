// End-to-end scenarios and the screenshots shown to the owner after each point.
//
//   BASE_URL=http://localhost:5173 DEMO_PASSWORD=demo-password-123 pnpm e2e
//
// Run it against a DEMO server (a scratch data folder seeded by tools/demo/seed.py), never against
// real data. One PNG per step goes to e2e/out/ (git-ignored). Exit code 1 on a failed assertion.
import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
// Node 24 strips the types of a .ts import: the strings come from the same catalog as the UI.
import { messages } from "../src/messages.ts";

const BASE_URL = process.env.BASE_URL ?? "http://localhost:5173";
const PASSWORD = process.env.DEMO_PASSWORD ?? "demo-password-123";
const OUT = new URL("./out/", import.meta.url);
mkdirSync(OUT, { recursive: true });

function check(condition, message) {
  if (!condition) throw new Error(`Assertion failed: ${message}`);
}

async function shot(page, name, { fullPage = false } = {}) {
  await page.screenshot({ path: fileURLToPath(new URL(`${name}.png`, OUT)), fullPage });
}

const mainNav = (page) => page.getByRole("navigation", { name: messages.shell.mainNav });

async function logIn(page) {
  await page.goto(BASE_URL);
  await page.getByLabel(messages.login.password).fill(PASSWORD);
  await page.getByRole("button", { name: messages.login.submit }).click();
  await mainNav(page).waitFor();
}

async function visible(locator, what) {
  await locator.first().waitFor();
  check(await locator.first().isVisible(), what);
}

// What the server itself says a task's status is, and a wait until it says the expected one.
function server(page) {
  const statusOf = async (id) =>
    (await (await page.request.get(`${BASE_URL}/api/tasks/${id}`)).json()).status;
  const settles = async (id, status) => {
    for (let tries = 0; tries < 20; tries += 1) {
      if ((await statusOf(id)) === status) return;
      await page.waitForTimeout(200);
    }
    check(false, `${id} is ${status} on the server (it is ${await statusOf(id)})`);
  };
  return { statusOf, settles };
}

const scenarios = {
  // Point 1: the shell and login.
  async shell(page) {
    await page.goto(BASE_URL);
    const { tabs, login } = messages;
    const password = page.getByLabel(login.password);
    const submit = page.getByRole("button", { name: login.submit });
    await password.waitFor();
    await shot(page, "01-login");
    // Under the pointer the primary button stays filled, in white (there is no blue).
    await submit.hover();
    await page.waitForTimeout(300);
    const fill = await submit.evaluate((button) => getComputedStyle(button).backgroundColor);
    check(fill === "rgb(255, 255, 255)", `the hovered primary button keeps its fill (${fill})`);
    await password.fill("not-the-password");
    await submit.click();
    await page.getByRole("alert").waitFor();
    check(
      (await page.getByRole("alert").textContent()) === login.invalid,
      "wrong password message",
    );
    await shot(page, "02-login-wrong-password");
    await password.fill(PASSWORD);
    await submit.click();
    const nav = mainNav(page);
    await nav.waitFor();
    for (const tab of Object.values(tabs)) {
      check(await nav.getByRole("link", { name: tab }).isVisible(), `${tab} tab is visible`);
    }
    await shot(page, "03-dashboard");
    await nav.getByRole("link", { name: tabs.kanban }).click();
    await page.getByRole("heading", { name: tabs.kanban, level: 1 }).waitFor();
    await shot(page, "04-kanban");
    await nav.getByRole("link", { name: tabs.others }).click();
    await page.getByRole("heading", { name: messages.others.title, level: 1 }).waitFor();
    await shot(page, "05-others");
    await page.reload();
    await nav.waitFor();
    check(page.url().endsWith("/others"), "a reload keeps the address and the session");
    await page.getByRole("button", { name: messages.logout }).click();
    await password.waitFor();
    await shot(page, "06-logged-out");
    // A login made at /login lands on the Dashboard, not on a not-found page.
    await page.goto(`${BASE_URL}/login`);
    await password.fill(PASSWORD);
    await submit.click();
    await page.getByRole("heading", { name: tabs.dashboard, level: 1 }).waitFor();
    check(new URL(page.url()).pathname === "/", "/login goes to the Dashboard after the login");
    await page.getByRole("button", { name: messages.logout }).click();
    await password.waitFor();
  },

  // Point 1b: the read-only preview of the seeded data (tools/demo/seed.py) in each tab.
  async preview(page) {
    const { tabs, dashboard, kanban } = messages;
    await logIn(page);
    // Point 2: the sidebar says what waits, what each project holds and what each agent is on.
    const { shell } = messages;
    await visible(mainNav(page).getByText(shell.pending), "the pending badge");
    const projects = page.getByRole("region", { name: shell.projects });
    await visible(projects.getByRole("link", { name: /Kairos/ }), "Kairos in the sidebar");
    const agents = page.getByRole("region", { name: shell.agents });
    await visible(agents.getByRole("link", { name: /working on/ }), "an agent at work");
    await visible(page.getByText(/^Synced \d+ s ago$/), "the sync line");
    const needsYou = page.getByRole("region", { name: dashboard.needsYou });
    await visible(needsYou.getByText("Rate-limit the token endpoint"), "the delivery request");
    await visible(needsYou.getByText(/Holds up t11 and t12/), "the cancellation");
    await visible(needsYou.getByText(dashboard.needs.openProject("Sandbox")), "the proposal");
    await shot(page, "07-preview-dashboard", { fullPage: true });

    const nav = mainNav(page);
    await nav.getByRole("link", { name: tabs.kanban }).click();
    const kairos = page.getByRole("main").getByRole("region", { name: "Kairos" });
    await visible(kairos.getByText(messages.count(messages.statuses.done, 12)), "its done count");
    const lab = page.getByRole("main").getByRole("region", { name: "Lab" });
    await visible(lab.getByText(kanban.project("Research", "paused")), "the paused Lab project");
    await shot(page, "08-preview-kanban", { fullPage: true });

    await nav.getByRole("link", { name: tabs.others }).click();
    for (const id of ["o1", "a1", "a2"]) {
      await visible(page.getByRole("row", { name: new RegExp(`^${id}`, "i") }), `agent ${id}`);
    }
    const row = page.getByRole("row", { name: /^a2/ });
    await visible(row.getByText("bug, chore"), "the scope of a2");
    await shot(page, "09-preview-others", { fullPage: true });
  },
  // A project in the sidebar opens its own page and is marked as the one open.
  async project(page) {
    await logIn(page);
    const projects = page.getByRole("region", { name: messages.shell.projects });
    const link = projects.getByRole("link", { name: /Kairos/ });
    await link.click();
    await page.getByRole("heading", { name: "Kairos", level: 1 }).waitFor();
    check((await link.getAttribute("aria-current")) === "page", "the open project is marked");
    await visible(page.getByText("Fix the login redirect loop"), "its tasks");
    await shot(page, "11-project");
  },

  // Point 3: the board, a new task, drags with a real mouse and keyboard, and a refusal.
  async board(page) {
    const { kanban, statuses } = messages;
    await logIn(page);
    await page.goto(`${BASE_URL}/kanban/kairos`);
    const column = (status) => page.getByRole("region", { name: statuses[status], exact: true });
    const card = (id) => page.getByRole("article", { name: new RegExp(`^${id} `) });
    const { statusOf, settles } = server(page);
    const drag = async (id, status) => {
      const from = await card(id).locator(".card-title").boundingBox();
      const to = await column(status).boundingBox();
      await page.mouse.move(from.x + 20, from.y + from.height / 2);
      await page.mouse.down();
      await page.mouse.move(to.x + to.width / 2, to.y + 60, { steps: 12 });
      await page.mouse.up();
    };

    await visible(page.getByRole("region", { name: kanban.board }), "the board");
    await visible(card("t11").getByText(kanban.blockedBy(["t06"])), "a blocked card");
    await visible(card("t08").getByText(kanban.waitingApproval), "a card waiting for approval");
    await visible(column("done").getByRole("button", { name: kanban.more(2) }), "folded done");
    // The board fits the window: its scrollbar is on screen and a long column scrolls itself.
    const fits = await page.evaluate(() => {
      const board = document.querySelector(".board").getBoundingClientRect();
      const done = document.querySelector('.column[data-status="done"] .cards');
      return {
        under: board.bottom - window.innerHeight,
        page: document.documentElement.scrollHeight - window.innerHeight,
        done: done.scrollHeight - done.clientHeight,
      };
    });
    check(fits.under <= 0, `the board ends inside the window (${fits.under} px under it)`);
    check(fits.page <= 0, `the board page does not scroll down (${fits.page} px)`);
    check(fits.done > 0, `the done column scrolls its own cards (${fits.done} px)`);
    await shot(page, "14-board");

    await page.getByRole("button", { name: kanban.newTask }).click();
    const form = page.getByRole("dialog", { name: kanban.newTask });
    await form.getByLabel(kanban.taskTitle).fill("Write the release notes");
    await shot(page, "15-new-task");
    await form.getByRole("button", { name: kanban.create }).click();
    await form.waitFor({ state: "detached" });
    await visible(column("backlog").getByText("Write the release notes"), "the new card");

    await drag("t02", "ready");
    await visible(column("ready").getByText("Export the board as CSV"), "the card moved");
    await settles("t02", "ready");

    await drag("t03", "ready");
    const refusal = page.getByRole("alert");
    await visible(refusal.getByText(kanban.wentBack("t03", "backlog")), "the refusal");
    await visible(refusal.getByText(kanban.gate("no_criteria")), "the gate that failed");
    await visible(column("backlog").getByText("Write the onboarding guide"), "the card is back");
    check((await statusOf("t03")) === "backlog", "the refused task stayed in Backlog");
    await shot(page, "16-refusal");
    await refusal.getByRole("button", { name: kanban.moveAnyway }).click();
    const override = page.getByRole("dialog", { name: kanban.overrideTitle("t03", "ready") });
    await visible(override, "the override");
    await shot(page, "17-move-anyway");
    await page.getByRole("button", { name: kanban.keep }).click();
    await refusal.getByRole("button", { name: kanban.dismiss }).click();

    // By keyboard: Space picks the card up, one arrow is one column, Space puts it down.
    await card("t01").focus();
    await page.keyboard.press("Space");
    await page.waitForTimeout(200);
    await page.keyboard.press("ArrowRight");
    await page.waitForTimeout(200);
    await page.keyboard.press("Space");
    await settles("t01", "backlog");

    await page.getByRole("button", { name: kanban.cancelledStrip(1) }).click();
    const why = page.getByText(kanban.cancelledBy(kanban.you, "The UI keeps one icon set."));
    await why.scrollIntoViewIfNeeded();
    await visible(why, "who cancelled and why");
    await shot(page, "18-cancelled");
  },

  // Point 4: filters, the table, by agent, a filtered drop and the search.
  async views(page) {
    const { kanban, statuses, search } = messages;
    await logIn(page);
    await page.goto(`${BASE_URL}/kanban/kairos`);
    const card = (id) => page.getByRole("article", { name: new RegExp(`^${id} `) });
    await card("t06").waitFor();
    await page.getByRole("button", { name: kanban.filter.button(0) }).click();
    await page.getByRole("checkbox", { name: "P1", exact: true }).check();
    await card("t06").waitFor({ state: "detached" });
    await shot(page, "19-filtered");
    await page.keyboard.press("Escape");
    // A drop on the filtered board still reaches the server.
    await card("t02").focus();
    for (const key of ["Space", "ArrowLeft", "Space"]) {
      await page.keyboard.press(key);
      await page.waitForTimeout(200);
    }
    await page
      .getByRole("region", { name: statuses.backlog, exact: true })
      .getByText("Export the board as CSV")
      .waitFor();
    await server(page).settles("t02", "backlog");
    const views = page.getByRole("navigation", { name: kanban.views.label });
    await views.getByRole("link", { name: kanban.views.table }).click();
    await page.getByRole("table").waitFor();
    check(page.url().includes("priority=P1"), "the table keeps the filter");
    await page.reload();
    await page.getByRole("table").waitFor();
    check(page.url().includes("view=table"), "a reload keeps the view");
    check((await page.getByRole("row").count()) === 2, "the filtered table has one task");
    await page.getByRole("button", { name: kanban.filter.button(1) }).click();
    await page.getByRole("button", { name: kanban.filter.clear }).click();
    await page.keyboard.press("Escape");
    await shot(page, "20-table");
    await views.getByRole("link", { name: kanban.views.agents }).click();
    await page.getByRole("region", { name: "a1", exact: true }).waitFor();
    await shot(page, "21-by-agent");
    await page.keyboard.press("Control+k");
    await page.getByRole("combobox", { name: search.field }).fill("session cookie");
    await shot(page, "22-search");
    await page.keyboard.press("Enter");
    await page.getByRole("dialog").waitFor({ state: "detached" });
    check(page.url().endsWith("/kanban/kairos/tasks/t11"), "the found task's page is open");
  },

  // Point 5a: the figures match the seed, the Agents tab, and a refresh that fails.
  async dashboard(page) {
    const { tabs, dashboard, agentsPage } = messages;
    const { stats } = dashboard;
    await logIn(page);
    const figures = page.getByRole("region", { name: stats.label });
    const figure = (name) => figures.getByRole("group", { name, exact: true });
    // The `board` scenario runs first and moves tasks: only what it leaves alone is pinned.
    await visible(
      figure(stats.waiting).getByRole("img", { name: "4", exact: true }),
      "four decisions wait",
    );
    await visible(figure(stats.blocked).getByText(stats.holdsUp("t06", 2)), "t06 holds up two");
    await visible(figure(stats.running).getByText(stats.slots(2, 5)), "the slots in use");
    const card = (name) => page.getByRole("region", { name, exact: true });
    await visible(card(dashboard.urgent.title).getByText("Fix the login redirect loop"), "P0");
    await visible(card(dashboard.blockedCard.title).getByText(dashboard.blockedCard.holds(2)), "2");
    await visible(card(dashboard.unstartedCard.title), "the unstarted");
    const activity = card(dashboard.activity.title);
    await visible(activity.getByText(/a1 attached evidence to/), "an agent's evidence");
    await visible(activity.getByText(/You overrode/).first(), "a gate the owner overrode");
    await visible(card(dashboard.epics.title).getByRole("link", { name: "Owner UI" }), "an epic");
    await shot(page, "23-dashboard", { fullPage: true });
    await page.setViewportSize({ width: 1024, height: 900 });
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    check(overflow <= 0, `the Dashboard at 1024 px does not scroll sideways (${overflow} px)`);
    await shot(page, "24-dashboard-1024", { fullPage: true });
    await page.setViewportSize({ width: 1440, height: 900 });
    // The server stops answering the tasks: the data stays and the banner says since when.
    await page.route("**/api/tasks", (route) => route.abort());
    await visible(page.getByText(/^Not refreshed since \d\d:\d\d\./), "the stale banner");
    await visible(card(dashboard.urgent.title).getByText("Fix the login redirect loop"), "kept");
    await shot(page, "25-dashboard-stale");
    await page.unroute("**/api/tasks");
    // The next poll heals it: nothing stays stale.
    await page.getByText(/^Not refreshed since/).waitFor({ state: "detached" });
    await figure(stats.running).getByRole("link").click();
    await page.getByRole("heading", { name: tabs.agents, level: 1 }).waitFor();
    await visible(card(agentsPage.profiles).getByText(agentsPage.plans), "the orchestrator");
    await shot(page, "26-agents");
  },

  // Point 6: a card opens its page; the delivery waits there, a title is edited, a comment is
  // written and the history shows the chain. Runs before `decide`, which approves t08.
  async taskPage(page) {
    const { task: words } = messages;
    await logIn(page);
    const { statusOf } = server(page);
    const title = "Show the queue size on every agent card";
    await page.goto(`${BASE_URL}/kanban/kairos/tasks/t08`);
    const banner = page.getByRole("region", { name: words.request });
    await visible(banner.getByText(words.deliveryAsk("a1")), "the delivery waits on its page");
    await visible(page.getByRole("region", { name: words.criteria }), "the criteria");
    await visible(page.getByText(words.criteriaMet(3, 3)), "all criteria met");
    await visible(page.getByRole("complementary", { name: words.history.title }), "the history");
    await visible(page.getByText(words.history.verified), "the chain is verified");
    check(
      (await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)) <= 0,
      "the task page does not scroll sideways",
    );
    await shot(page, "30-task-page", { fullPage: true });

    // A card that is dragged and put down over its own title does not open the page.
    await page.goto(`${BASE_URL}/kanban/kairos`);
    const link = page.getByRole("link", { name: title });
    await link.waitFor();
    const box = await link.boundingBox();
    const [x, y] = [box.x + 12, box.y + box.height / 2];
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x, y + 40, { steps: 6 });
    await page.mouse.move(x, y, { steps: 6 });
    await page.mouse.up();
    await page.waitForTimeout(400);
    check(new URL(page.url()).pathname === "/kanban/kairos", "a drag does not open the page");
    await link.click();
    await page.getByRole("heading", { level: 1, name: title }).waitFor();
    check(new URL(page.url()).pathname === "/kanban/kairos/tasks/t05", "a click opens it");
    const tree = page.getByRole("region", { name: words.epics.title });
    await visible(tree.getByRole("link", { name: /Show the queue size/ }), "the epic tree");

    await page.getByRole("button", { name: words.edit(words.titleLabel) }).click();
    await page.getByRole("textbox", { name: words.titleLabel }).fill(`${title}, per agent`);
    await page.getByRole("button", { name: words.save }).click();
    await page.getByRole("heading", { level: 1, name: `${title}, per agent` }).waitFor();
    const read = async (path) => (await page.request.get(`${BASE_URL}/api/${path}`)).json();
    check((await read("tasks/t05")).title === `${title}, per agent`, "the server has the title");
    await page.getByRole("textbox", { name: words.comments.field }).fill("Looks right to me.");
    await page.getByRole("button", { name: words.comments.submit }).click();
    await visible(page.getByText("Looks right to me."), "the comment shows");
    const said = await read("tasks/t05/comments");
    check(said.at(-1)?.text === "Looks right to me.", "the server has the comment");
    await visible(page.getByText(/You edited title/), "the edit is in the history");
    await visible(page.getByText(words.history.verified), "the chain still holds");
    check((await statusOf("t05")) === "ready", "editing moved nothing");
    await shot(page, "31-task-page-edited", { fullPage: true });

    // The owner assigns: out of scope is refused with the reason, then a1 takes it and gives it back.
    const { assigning } = words;
    const picker = page.getByRole("combobox", { name: assigning.field });
    const assign = page.getByRole("button", { name: assigning.assign, exact: true });
    await picker.selectOption("a2");
    await assign.click();
    await visible(page.getByRole("alert"), "a2 does not take features");
    check((await read("tasks/t05")).assignee === null, "nothing was assigned");
    await shot(page, "32-task-assign-refused", { fullPage: true });
    await picker.selectOption("a1");
    await assign.click();
    const remove = page.getByRole("button", { name: assigning.remove, exact: true });
    await remove.waitFor();
    check((await read("tasks/t05")).assignee === "a1", "the server has the assignee");
    await shot(page, "33-task-assigned", { fullPage: true });
    await remove.click();
    const why = page.getByRole("dialog");
    await why.getByRole("textbox").fill("Not yet.");
    await why.getByRole("button", { name: assigning.removeConfirm }).click();
    await picker.waitFor();
    check((await read("tasks/t05")).assignee === null, "the assignee was removed");
  },

  // Point 7: Others. Issue a token, use it on /mcp, revoke it, and see it refused. The secret
  // is read from the page and never saved: its screenshot masks it.
  async others(page) {
    const { others, tabs } = messages;
    await logIn(page);
    await mainNav(page).getByRole("link", { name: tabs.others }).click();
    await page.getByRole("heading", { level: 1, name: others.title }).waitFor();
    const agents = page.getByRole("region", { name: others.agents });
    for (const id of ["o1", "a1", "a2"]) {
      await visible(agents.getByRole("row", { name: new RegExp(`^${id}`) }), `agent ${id}`);
    }
    const tokens = page.getByRole("region", { name: others.tokens });
    await visible(tokens.getByText(others.revoked), "the revoked token of the seed");
    await shot(page, "40-others", { fullPage: true });

    await page.getByRole("button", { name: others.issue }).click();
    const form = page.getByRole("dialog", { name: others.issueForm.title });
    await form.locator("select").selectOption("o1");
    await form.getByRole("button", { name: others.issueForm.submit }).click();
    const panel = page.getByRole("region", { name: others.secret.label });
    const secret = (await panel.locator("code").textContent()) ?? "";
    check(secret.startsWith("kai_"), "a secret was issued");
    await page.screenshot({
      path: fileURLToPath(new URL("41-secret.png", OUT)),
      mask: [panel.locator("code")],
    });
    const ping = () =>
      page.request.post(`${BASE_URL}/mcp`, {
        headers: {
          Authorization: `Bearer ${secret}`,
          "Content-Type": "application/json",
          Accept: "application/json, text/event-stream",
        },
        data: { jsonrpc: "2.0", id: 1, method: "ping" },
      });
    check((await ping()).status() === 200, "the new token is accepted on /mcp");
    await panel.getByRole("button", { name: others.secret.done }).click();
    check(!(await page.content()).includes(secret), "the secret is gone from the page");

    // The row of the token just issued, not an older revoked one of the same agent.
    const listed = await (await page.request.get(`${BASE_URL}/api/tokens`)).json();
    const issued = listed.find((token) => token.agent_id === "o1" && token.revoked_at === null);
    check(issued !== undefined, "the new token is listed");
    const row = tokens.getByRole("row", { name: new RegExp(`^${issued.id.slice(0, 8)}`) });
    await row.getByRole("button", { name: /^Revoke tok_/ }).click();
    await page.getByRole("dialog").getByRole("button", { name: others.revoke }).click();
    await visible(row.getByText(others.revoked), "the new token is marked revoked");
    check((await ping()).status() === 401, "a revoked token is refused on /mcp");
  },

  // Point 5b: read a delivery in full and approve it, reject a cancellation, open a project and
  // take on an idea. Runs after `board`, which needs these requests untouched.
  async decide(page) {
    const { dashboard } = messages;
    const { needs, proposed, stats } = dashboard;
    await logIn(page);
    const { statusOf, settles } = server(page);
    const card = (name) => page.getByRole("region", { name, exact: true });
    const list = card(dashboard.needsYou);
    const item = (text) => list.getByRole("article").filter({ hasText: text });
    const delivery = item("Rate-limit the token endpoint");
    await delivery.getByRole("button", { name: needs.details.show }).click();
    await visible(delivery.getByRole("heading", { name: needs.details.criteria }), "in full");
    await shot(page, "27-request-open", { fullPage: true });
    const cancel = item("Fix the login redirect loop");
    await cancel.getByRole("button", { name: needs.act.approveCancel }).click();
    const sure = page.getByRole("dialog");
    await visible(sure.getByRole("button", { name: needs.act.keep }), "asked twice");
    await shot(page, "28-confirm-cancel");
    await sure.getByRole("button", { name: needs.act.keep }).click();
    await cancel.getByRole("button", { name: needs.act.reject, exact: true }).click();
    const note = page.getByRole("dialog", { name: needs.act.rejectTitle.cancellation("t06") });
    await note.getByRole("textbox").fill("The loop still happens on a fresh profile.");
    await note.getByRole("button", { name: needs.act.reject, exact: true }).click();
    await cancel.waitFor({ state: "detached" });
    check((await statusOf("t06")) === "in_progress", "the task goes on");

    // Right after a decision the list ignores Approve for a moment: no reader is this quick.
    await page.waitForTimeout(600);
    await delivery
      .getByRole("button", { name: needs.act.approve, exact: true })
      .dblclick({ delay: 150 });
    await delivery.waitFor({ state: "detached" });
    await settles("t08", "done");
    const done = page.getByRole("group", { name: stats.done, exact: true });
    await visible(done.getByText(stats.approvedToday("13")), "approved today counts it");

    // The project slid up under the pointer, and the second click of the pair did not approve it.
    await page.waitForTimeout(1500);
    const project = item(needs.openProject("Sandbox"));
    await project.getByRole("button", { name: needs.act.approve, exact: true }).click();
    await project.waitFor({ state: "detached" });

    const joining = item(needs.access.enrol.agent("builder"));
    await visible(joining.getByText("ABABAB"), "the code the terminal printed");
    await shot(page, "28b-access-request", { fullPage: true });
    await page.waitForTimeout(600);
    await joining.getByRole("button", { name: needs.act.approve, exact: true }).click();
    await joining.waitFor({ state: "detached" });
    await visible(list.getByText(needs.none), "nothing waits");
    const projects = page.getByRole("region", { name: messages.shell.projects });
    await visible(projects.getByRole("link", { name: /Sandbox/ }), "the project exists");

    const ideas = card(proposed.title);
    const idea = ideas.getByRole("article").filter({ hasText: "Warn before a token expires" });
    await page.waitForTimeout(600);
    await idea.getByRole("button", { name: proposed.accept }).click();
    await idea.waitFor({ state: "detached" });
    await settles("t26", "backlog");
    await shot(page, "29-decided", { fullPage: true });
  },

  // The lock notice, with the server's refusal played by the browser: one colour from end to end.
  async lock(page) {
    await page.route("**/api/session", (route) =>
      route.request().method() === "POST"
        ? route.fulfill({
            status: 429,
            headers: { "Retry-After": "252" },
            contentType: "application/problem+json",
            body: JSON.stringify({ code: "locked", message: "Locked." }),
          })
        : route.continue(),
    );
    await page.goto(BASE_URL);
    await page.getByLabel(messages.login.password).fill("anything");
    await page.getByRole("button", { name: messages.login.submit }).click();
    const head = page.getByRole("alert");
    await head.waitFor();
    const colour = (element) => getComputedStyle(element).color;
    const [first, rest] = [await head.evaluate(colour), await head.locator("..").evaluate(colour)];
    check(first === rest, `the lock notice is one colour (${first} and ${rest})`);
    await shot(page, "12-login-locked");
  },

  // A name far longer than the page, as an agent may propose one: nothing scrolls sideways.
  async longNames(page) {
    const long = "x".repeat(10_000);
    await page.route("**/api/projects", (route) =>
      route.fulfill({ json: [{ id: "kairos", title: long, area: long, status: "active" }] }),
    );
    await logIn(page);
    for (const path of ["/kanban", "/kanban/kairos"]) {
      await page.goto(`${BASE_URL}${path}`);
      await visible(page.getByRole("main").getByText(long), "the long name");
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      check(overflow <= 0, `${path} with a long name does not scroll sideways (${overflow} px)`);
    }
    await shot(page, "13-long-name");
  },

  // The layout holds from 1024 to 1920 px: no page scrolls sideways.
  async widths(page) {
    await logIn(page);
    for (const width of [1024, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      const pages = { dashboard: "/", kanban: "/kanban", board: "/kanban/kairos" };
      for (const [name, path] of Object.entries(pages)) {
        await page.goto(`${BASE_URL}${path}`);
        await visible(page.getByText(/^Synced \d+ s ago$/), "the lists have arrived");
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - window.innerWidth,
        );
        check(overflow <= 0, `${path} at ${width} px does not scroll sideways (${overflow} px)`);
        await shot(page, `10-width-${width}-${name}`);
      }
    }
  },
};

const browser = await chromium.launch();
let failed = false;
try {
  for (const [name, scenario] of Object.entries(scenarios)) {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
    try {
      await scenario(page);
      console.log(`ok   ${name}`);
    } catch (error) {
      failed = true;
      console.error(`FAIL ${name}: ${error.message}`);
      // A secret on screen when a step fails must not end up in the picture.
      await page
        .screenshot({
          path: fileURLToPath(new URL(`FAIL-${name}.png`, OUT)),
          mask: [page.locator(".secret-panel code")],
        })
        .catch(() => {});
    }
    await context.close();
  }
} finally {
  await browser.close();
}
process.exit(failed ? 1 : 0);
