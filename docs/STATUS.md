# Kairos status

> **Read this first.** If context was lost, this file says where we are. Rewrite it (do not append) when closing each block of work. Keep it short: it is read on every resume. What each block built is in [`HISTORY.md`](HISTORY.md); deferred findings and accepted risks are in [`RISKS.md`](RISKS.md).

**Last updated:** 2026-12-22 · **Phase:** stage 1, slice 6 (dogfood). Everything the code needed is in `main` (up to PR #93): the six slices, access requests, the working loop (`PLAN.md`, `sync-plan`), the session secret guard ([ADR-0010](adr/0010-guard-sessions-from-other-agents-access.md), [ADR-0011](adr/0011-guard-acts-not-mentions.md)) and the owner's first-day guide ([`FIRST-DAY.md`](FIRST-DAY.md)). Only the first day on the real board remains.

## Where we are

- The Kairos container (`kairos-kairos-1`, `127.0.0.1:8000`) was **stopped by the owner** on 2026-12-09 while testing; its data is intact in the `kairos-data` volume. Start it with `docker compose up -d --wait` (add `--build` to show the new UI). Whether its board is still empty has not been checked: step 1 of `FIRST-DAY.md` says to look before going on.
- `builder-kairos` asked for a profile (types bug, chore, feature, research; no project, because `kairos` is not open yet) and waits for the owner's approval in "Needs you". A profile called `builder` already exists.
- **UI redesign, top priority:** the owner approved the pointillist design system ([`design/DESIGN-SYSTEM.md`](design/DESIGN-SYSTEM.md), [ADR-0012](adr/0012-pointillist-design-system.md), mock in `design/2026-12-09-ui-system/`; BOOT-055). Its [plan](superpowers/plans/2026-12-09-ui-redesign-pointillist.md) (five slices, five PRs) is in `main`; **slices 1 to 3 are merged (PRs #73, #74, #77)**. **Slice 4 (Kanban) is not done, by the owner's decision of 2026-12-22:** shown the version built from the mock, the owner preferred the Kanban as it was in `main`, so it keeps that design. BOOT-068 (PR #94) leaves only two fixes: the new task form focuses the field the server refused, and many criteria no longer widen a card. The task page, Agents and Others keep their layout until slice 5.
- Also in `main`: the [spec for compact MCP answers](superpowers/specs/2026-12-09-compact-mcp-answers-design.md) (no plan or code yet). `PLAN.md` holds the open work: the redesign slices still to do and two backend optimizations (BOOT-058, merged). The README shows a Dashboard screenshot (BOOT-064).
- Token cost: the startup docs were the biggest fixed cost, so the long history and the deferred findings moved out of this file. A second step, not started, would make the MCP tools answer less (every write returns the whole task, and the list tools return every task with its evidence); it needs a spec and a plan.

## Next (in order)

1. The first day on the real board ([`FIRST-DAY.md`](FIRST-DAY.md)), with the owner: it is also the acceptance test of stage 1.
2. The UI redesign: slice 5 (plan Tasks 12 to 14: task page, Agents, Others, and deleting the alias tokens, which `kanban.css` still uses: rename them there without changing its look). It goes before everything else.
3. Two backend optimizations, each its own PR (`PLAN.md`), and compact MCP answers (its spec is approved; the plan is next).

## Waiting on the owner

- Merge PR #94 (**Squash and merge**), then rebuild the container with `docker compose up -d --wait --build`. On the Dashboard, compare `.stat` padding with the mock: it adds its own padding to the panel's.
- The Dependabot pull requests #80 to #92 are open.
- Approve the `builder-kairos` card in "Needs you", then run `python tools/kairos_agent.py start builder-kairos` in their own terminal.
- Discard the proposal for **KAI-1** (the task page's three differences from the old mockup) when it reaches the Dashboard: the new design makes it moot.
- Decide how agents finish tasks that have subtasks if the slice 2 rule is not what you want: subtasks are items with ids, and the carrier moves them among `todo`, `in_progress` and `in_review`; only the owner approves.

## How to resume ("continúa por donde lo dejaste")

Default execution mode is **native**: Claude does the tasks itself with `superpowers:executing-plans`, then an independent review of the branch (on UI points: the `unslop` design audit, then the `reviewer` agent). Subagent-driven only if the owner asks.

1. Read this file, then `CLAUDE.md`. Open the current plan in `docs/superpowers/plans/` only when you work on it (slice 6: `2026-12-07-stage-1-slice-6-dogfood.md`). Open `RISKS.md` only before touching an area it lists.
2. Run `gh pr list` to see what the owner merged. Start every new task from `origin/main` in its own worktree (`git worktree add ../Kairos-wt/<ID> -b <branch> origin/main`). Check `git worktree list` first: the next free `BOOT-` number is the highest one in the branches plus one. Push with `git push -u origin <branch>`.
3. Rulings still in force: **pnpm only** for JavaScript/TypeScript, **uv** for Python (prefix `C:\Users\nebur\AppData\Local\Microsoft\WinGet\Links` on PATH when `uv` is not found); dev dependency `httpx2`, not `httpx`; TypeScript stays on 5.x (`openapi-typescript` crashes on 7); use Git Bash for `curl`; the project hooks block `npm`, force-push, `git add .` and `gh pr merge`; a test folder must never be called `http` or `mcp` (it shadows the library).
4. The stage 0 ledger (git-ignored scratch) is at `D:\FuckEstudios\Idiomas\Kairos-wt\stage0\.superpowers\sdd\2026-11-26-stage-0-foundations\progress.md`; it holds the deferred minor findings.
5. Update this file when the next block is done.
