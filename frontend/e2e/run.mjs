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

const scenarios = {
  // Point 1: the shell and login.
  async shell(page) {
    await page.goto(BASE_URL);
    const { tabs, login } = messages;
    const password = page.getByLabel(login.password);
    const submit = page.getByRole("button", { name: login.submit });
    await password.waitFor();
    await shot(page, "01-login");
    // Under the pointer the primary button stays blue, a shade darker.
    await submit.hover();
    await page.waitForTimeout(300);
    const fill = await submit.evaluate((button) => getComputedStyle(button).backgroundColor);
    check(fill === "rgb(0, 98, 204)", `the hovered primary button keeps its fill (${fill})`);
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
    await page.getByRole("heading", { name: tabs.others, level: 1 }).waitFor();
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
    const { tabs, dashboard, kanban, others } = messages;
    await logIn(page);
    // Point 2: the sidebar says what waits, what each project holds and what each agent is on.
    const { shell } = messages;
    await visible(mainNav(page).getByText(shell.pending), "the pending badge");
    const projects = page.getByRole("region", { name: shell.projects });
    await visible(projects.getByRole("link", { name: /Kairos/ }), "Kairos in the sidebar");
    const agents = page.getByRole("region", { name: shell.agents });
    await visible(agents.getByTitle(shell.activity.working), "an agent at work");
    await visible(page.getByText(/^Synced \d+ s ago$/), "the sync line");
    const needsYou = page.getByRole("region", { name: dashboard.needsYou });
    await visible(needsYou.getByText("Rate-limit the token endpoint"), "the delivery request");
    await visible(needsYou.getByText(dashboard.request("cancellation", "a1")), "the cancellation");
    await visible(
      needsYou.getByText(dashboard.proposal("open_project", "sandbox")),
      "the proposal",
    );
    const counts = page.getByRole("region", { name: dashboard.tasksByStatus });
    await visible(counts.getByText(dashboard.blocked(2)), "two blocked tasks");
    await shot(page, "07-preview-dashboard", { fullPage: true });

    const nav = mainNav(page);
    await nav.getByRole("link", { name: tabs.kanban }).click();
    const kairos = page.getByRole("region", { name: "Kairos" });
    await visible(kairos.getByText("Fix the login redirect loop"), "a task of the Kairos project");
    await visible(kairos.getByText(kanban.blockedBy(["t06"])), "a blocked task");
    const lab = page.getByRole("region", { name: "Lab" });
    await visible(lab.getByText(kanban.project("Research", "paused")), "the paused Lab project");
    await shot(page, "08-preview-kanban", { fullPage: true });

    await nav.getByRole("link", { name: tabs.others }).click();
    for (const id of ["o1", "a1", "a2"]) {
      await visible(page.getByText(id, { exact: true }), `agent ${id}`);
    }
    await visible(
      page.getByText(others.agentMeta("agent", ["bug", "chore"], ["kairos"], 2)),
      "the scope of a2",
    );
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
      for (const [name, path] of Object.entries({ dashboard: "/", kanban: "/kanban" })) {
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
      await shot(page, `FAIL-${name}`).catch(() => {});
    }
    await context.close();
  }
} finally {
  await browser.close();
}
process.exit(failed ? 1 : 0);
