# Roadmap

Status: ⬜ pending · 🟦 in progress · ✅ done. The detail of each stage lives in its plan (`docs/superpowers/plans/`).

## Goal

**The owner runs the development of Kairos, and then the rest of their projects, on Kairos itself: agents work only on what was assigned to them and deliver it with evidence, nothing closes without the owner's decision, and the history can prove it.**

It is reached when stage 4 is closed and, for **two weeks in a row**:

- every pull request merged in this repo, except dependency updates, belongs to a task that is `Done` on the board;
- every one of those tasks was approved by the owner, and `python -m kairos.features.history` prints `OK`;
- a backup has been restored into an empty volume and the same check prints `OK` on it;
- Kairos has made no call to the Anthropic API.

## Closing a stage (strict)

**One stage is open at a time. The next one does not start until every box of the open stage's "Closes when" list is ticked.**

1. A box is ticked only with its evidence beside it: a merged pull request, the output of a command, or the owner's words with their date. "It is built" is not evidence, and neither is a rehearsal.
2. While a stage is open, nothing of a later stage gets a spec, a plan or code. An idea for later goes to `FEATURES.md` or stays in `PLAN.md` marked with its stage.
3. The only exceptions are a security fix, a broken `main` and dependency updates.
4. The boxes that say **(owner)** are the owner's: a session never ticks them on its own reading.
5. Only the owner adds, removes or softens a box. If one turns out to be wrong, say so and ask; do not work around it.
6. When the last box is ticked, the owner says the stage is closed. That date is written in its heading, and only then does `STATUS.md` name the next stage.

## Stage −1: Design — ✅

Brainstorming, spec, ADRs, repo context. **Exits when the owner approves the spec.**

## Stage 0: Foundations and spike — ✅

Plan: [`superpowers/plans/2026-11-26-stage-0-foundations.md`](superpowers/plans/2026-11-26-stage-0-foundations.md) (nine tasks, five PRs, spike first).

- Tooling: `uv` + `pyproject`, `pnpm` + Vite, a single `check` command (lint, types, tests on both sides).
- Repo skeleton following the map in `CLAUDE.md`; Docker "hello world" with a named volume and the port on `127.0.0.1`.
- `.claude/`: base agents, path-scoped rules, hooks (formatting, blocking destructive commands, a reminder to update `STATUS.md`).
- CI (GitHub Actions) + Dependabot + PR template, in their own PR. The `main` ruleset (imported by the owner).
- **MCP spike** (throwaway) — ✅ done (PR #4, ADR-0005): per-agent token works on Windows; a per-subagent token is an opt-in verified only through `--agents`.

**Milestone:** `check` is green in CI and the spike answers the two questions in ADR-0005.

## Stage 1: "Dogfood-ready" core — ✅ closed by the owner on 2026-12-23

Cut into six slices, each with its own plan ([decomposition](superpowers/specs/2026-11-26-stage-1-decomposition-design.md)): pure domain → persistence and history → REST and owner login → MCP, agents and tokens → the owner's UI → dogfood. All six are built. Slice 5 was widened on 2026-12-03 with work brought forward from stage 2 ([design](superpowers/specs/2026-12-03-stage-1-slice-5-ui-redesign-design.md)), and the whole UI took the Dashboard's design on 2026-12-22 ([ADR-0013](adr/0013-dashboard-is-the-reference-design.md)).

**Goal of the stage:** the agents use Kairos to track Kairos's own tasks.

**Closes when:**

- [x] The six slices and the redesign are in `main` (last: PR #96).
- [x] Reads cost a fixed number of queries and do not wait for a writer (BOOT-071, PR #97, merged 2026-12-22).
- [x] The three small bugs of `PLAN.md` are fixed (BOOT-072, PR #98, merged 2026-12-22).
- [x] The MCP tools answer in short (BOOT-074, PR #99, merged 2026-12-22).
- [x] Status times and task saves cost what changed (BOOT-075, PR #101, merged 2026-12-22; [design](superpowers/specs/2026-12-22-status-times-and-saves-design.md) approved by the owner the same day).
- [x] No Dependabot pull request that was open on 2026-12-22 is left: each is merged or closed **(owner)**. Evidence: PR #102 merged with the nine updates; #81, #84, #85 and #87 to #92 closed.
- [x] The real container runs the `main` of that moment **(owner)**. Evidence: image built on 2026-12-22 at 21:30, after PR #102.
- [x] The first day is done on the real board with a real task ([`FIRST-DAY.md`](FIRST-DAY.md), step 6): the task is `Done`, its pull request is merged and the history check prints `OK` **(owner)**. What was tried before 2026-12-22 (the orchestrator joining, the plan synced as KAI-1 to KAI-6) was a rehearsal and does not count. Evidence: KAI-7, PR #103 merged on 2026-12-23; the approval and the history check were confirmed by the owner that day.
- [x] What got in the way that day is written in `FEATURES.md` (IDEA-27 and IDEA-28).

## Stage 2: Board and dashboard — 🟦 the open stage

- **First, what got in the way on the first day:** a task that reads like a pull request (IDEA-27) and a card that opens from anywhere on it (IDEA-28).
- Filtering by subtask status and progress % (the other board filters moved to slice 5).
- Views for hierarchy, dependencies and semantic dates (the model already exists since stage 1).
- Dashboard items of spec §10 that the mockup leaves out (progress per project, overdue, recent activity) and live updates (SSE).

**Goal of the stage:** the owner sees what is late, blocked or moving without opening a task or reloading the page.

**Closes when:**

- [ ] The board filters by subtask status and by progress in its three views, and the filter survives a reload.
- [ ] The hierarchy, the dependencies and the dates each have a view, designed before it is built and approved **(owner)**.
- [ ] The Dashboard shows progress per project, overdue tasks and recent activity.
- [ ] How live updates reach the page is decided in an ADR, and a change made by an agent shows in an open page as that ADR says, also after the connection drops.
- [ ] `pnpm e2e` covers each of the above and passes.
- [ ] Every task of the stage was carried on the real board, from `Ready` to `Done`.
- [ ] The owner used it for a week of work and says it is good **(owner)**.

## Stage 3: Automations — ⬜ waits for stage 2

- JSON workflow engine (trigger → conditions → actions), scheduling (cron), reminders and notifications, webhooks.
- Three editing modes over the same JSON: visual builder, declarative file and API (agents).

**Goal of the stage:** Kairos does the repetitive part, and never what only the owner may do.

**Closes when:**

- [ ] A workflow runs from each kind of trigger (an event, a schedule, a webhook), and its runs are in the history as the system's.
- [ ] A test shows that no automation can approve, cancel or delete, whatever its JSON says.
- [ ] The same workflow can be written in the three editing modes and gives the same JSON.
- [ ] A recurring task makes its next instance by itself.
- [ ] Two real automations ran for a week on the real board without a manual fix **(owner)**.

## Stage 4: Execution and hardening — ⬜ waits for stage 3

- Host runner to launch agents (Claude Code CLI) from automations, with limits and prior approval.
- Passkeys, scheduled backups and restore, portfolio README, passes over `FEATURES.md`.

**Goal of the stage:** Kairos can start the work and survive losing the machine.

**Closes when:**

- [ ] The runner launches a session only for a task the owner approved, and a test shows it stops at each of its limits.
- [ ] The owner logs in with a passkey **(owner)**.
- [ ] A scheduled backup is restored into an empty volume, the board is the same and the history check prints `OK`.
- [ ] A person who does not know the project starts it by following the README alone **(owner)**.
- [ ] The conditions of the goal at the top of this file held for two weeks in a row **(owner)**.
