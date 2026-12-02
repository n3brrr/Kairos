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

async function shot(page, name) {
  await page.screenshot({ path: fileURLToPath(new URL(`${name}.png`, OUT)) });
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
    const nav = page.getByRole("navigation");
    await nav.waitFor();
    for (const tab of Object.values(tabs)) {
      check(await nav.getByRole("link", { name: tab }).isVisible(), `${tab} tab is visible`);
    }
    await shot(page, "03-dashboard");
    await nav.getByRole("link", { name: tabs.kanban }).click();
    await page.getByRole("heading", { name: tabs.kanban, level: 2 }).waitFor();
    await shot(page, "04-kanban");
    await nav.getByRole("link", { name: tabs.others }).click();
    await page.getByRole("heading", { name: tabs.others, level: 2 }).waitFor();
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
    await page.getByRole("heading", { name: tabs.dashboard, level: 2 }).waitFor();
    check(new URL(page.url()).pathname === "/", "/login goes to the Dashboard after the login");
    await page.getByRole("button", { name: messages.logout }).click();
    await password.waitFor();
  },
};

const browser = await chromium.launch();
let failed = false;
try {
  for (const [name, scenario] of Object.entries(scenarios)) {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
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
