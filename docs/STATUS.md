# Kairos status

> **Read this first.** If context was lost, this file says where we are. Rewrite it (do not append) when closing each block of work. Keep it short: it is read on every resume. What each block built is in [`HISTORY.md`](HISTORY.md); deferred findings and accepted risks are in [`RISKS.md`](RISKS.md).

**Last updated:** 2026-12-22 · **Open stage:** stage 1. **The goal of the project and the "Closes when" list of each stage are in [`ROADMAP.md`](ROADMAP.md). A stage closes strictly: nothing of stage 2 starts until every box of stage 1 is ticked with its evidence.**

## Where we are

- The six slices of stage 1 and the UI redesign ([ADR-0013](adr/0013-dashboard-is-the-reference-design.md): the Dashboard as built is the reference) are in `main` (up to PR #96).
- **In review, independent of each other:** BOOT-071 (PR #97, cheap reads that do not wait for a writer), BOOT-072 (PR #98, three small bugs), BOOT-074 (PR #99, compact MCP answers) and BOOT-073 (PR #100, this goal and these stage gates).
- **The first day is not done.** The orchestrator joined and the plan was synced as KAI-1 to KAI-6, but the owner said on 2026-12-22 that those tasks were only a rehearsal. No task has gone all the way to `Done`.
- The real container (`kairos-kairos-1`, `127.0.0.1:8000`) is running and healthy, and its history check printed `OK: 42 events verified` on 2026-12-22. It still serves a build older than PR #95.
- **Backups stay in stage 4** (the owner, 2026-12-22): Kairos is not stable enough for daily use yet, so nothing irreplaceable should live only on the board until then.

## Next (in order)

1. **Owner:** merge the pull requests in review.
2. **Owner:** merge BOOT-075 after #97 and #100, which it is built on: status times and task saves cost what changed ([design](superpowers/specs/2026-12-22-status-times-and-saves-design.md)). It is the last code planned for stage 1. Its migration 0006 adds two indexes when the container starts.
3. **Owner:** update the real container, then the first day with a real task ([`FIRST-DAY.md`](FIRST-DAY.md)). The task is still to be chosen: a small one from `RISKS.md` would do.
4. Tick the boxes of stage 1 in `ROADMAP.md` with their evidence. Only when the owner says it is closed does stage 2 start.

## Waiting on the owner

- The Dependabot pull requests #81, #84, #85 and #87 to #92: merge or close each.
- In the app: discard the rehearsal proposals KAI-1 to KAI-6 (KAI-2 to KAI-4 are fixed by BOOT-072, the redesign made KAI-1 moot, KAI-5 and KAI-6 belong to stage 2), and decide on the `builder-kairos` request if it still waits (a profile called `builder` already exists).
- Decide how agents finish tasks that have subtasks if the slice 2 rule is not what you want: subtasks are items with ids, and the carrier moves them among `todo`, `in_progress` and `in_review`; only the owner approves.

## How to resume ("continúa por donde lo dejaste")

Default execution mode is **native**: Claude does the tasks itself with `superpowers:executing-plans`, then an independent review of the branch (the `reviewer` agent, once per slice). Subagent-driven only if the owner asks.

1. Read this file, then `CLAUDE.md`. Open the current plan in `docs/superpowers/plans/` only when you work on it (slice 6: `2026-12-07-stage-1-slice-6-dogfood.md`). Open `RISKS.md` only before touching an area it lists.
2. Run `gh pr list` to see what the owner merged. Start every new task from `origin/main` in its own worktree (`git worktree add ../Kairos-wt/<ID> -b <branch> origin/main`). Check `git worktree list` first: the next free `BOOT-` number is the highest one in the branches plus one. Push with `git push -u origin <branch>`.
3. Rulings still in force: **pnpm only** for JavaScript/TypeScript, **uv** for Python (prefix `C:\Users\nebur\AppData\Local\Microsoft\WinGet\Links` on PATH when `uv` is not found); dev dependency `httpx2`, not `httpx`; TypeScript stays on 5.x (`openapi-typescript` crashes on 7); use Git Bash for `curl`; the project hooks block `npm`, force-push, `git add .` and `gh pr merge`; a test folder must never be called `http` or `mcp` (it shadows the library).
4. The stage 0 ledger (git-ignored scratch) is at `D:\FuckEstudios\Idiomas\Kairos-wt\stage0\.superpowers\sdd\2026-11-26-stage-0-foundations\progress.md`; it holds the deferred minor findings.
5. Update this file when the next block is done.
