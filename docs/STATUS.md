# Kairos status

> **Read this first.** If context was lost, this file says where we are. Rewrite it (do not append) when closing each block of work. Keep it short: it is read on every resume. What each block built is in [`HISTORY.md`](HISTORY.md); deferred findings and accepted risks are in [`RISKS.md`](RISKS.md).

**Last updated:** 2026-12-24 · **Open stage:** stage 2, board and dashboard. **Stage 1 was closed by the owner on 2026-12-23.** The goal of the project and what closes each stage are in [`ROADMAP.md`](ROADMAP.md); nothing of stage 3 starts until every box of stage 2 is ticked with its evidence.

## Where we are

- Stage 1 is in `main` (up to PR #104) and the agents track Kairos's own work on the real board: KAI-7 went all the way, from `Ready` to `Done`, with its pull request merged.
- After the close: the command guards also cover PowerShell and `CLAUDE.md` is shorter (BOOT-079, PR #114). The eight Dependabot updates open on 2026-12-24 (#106 to #113) are applied together in BOOT-080, waiting for the owner's merge.
- The first design of stage 2 is approved: [a task that reads like a pull request, and a card that opens anywhere](superpowers/specs/2026-12-23-read-like-a-pr-design.md) (BOOT-078). The owner asked on 2026-12-23 to leave it **documented only for now**: no plan and no code until they say so.
- The real container (`kairos-kairos-1`, `127.0.0.1:8000`) has the code of PR #102 and was stopped on 2026-12-23; `docker compose up -d --wait` starts it with its data.
- `python tools/e2e.py` runs the Playwright scenarios on a throwaway demo with one command (BOOT-081). It is not in CI yet.
- **Backups stay in stage 4** (the owner, 2026-12-22): Kairos is not stable enough for daily use yet, so nothing irreplaceable should live only on the board until then.

## Next (in order)

1. **Owner:** say when to start that design. It covers the two things that got in their way on the first day ([`FEATURES.md`](FEATURES.md)): a task that reads like a pull request, *What changed / Why / How it was tested* (IDEA-27), and a card that opens from anywhere on it (IDEA-28).
2. Then a plan, the tasks on the board, and the code: the card first, then the deliveries.
3. The rest of stage 2 in `ROADMAP.md`. `PLAN.md` already holds two entries for it, without an id because their rehearsal copies were cancelled on the board: the filter by subtask progress and how live updates reach the page.

## Waiting on the owner

- Merge the BOOT-080 pull request; Dependabot's #106 to #113 are then redundant. Playwright 1.66 needs its browser once: `pnpm exec playwright install chromium` from `frontend/`.
- In the app: decide on the `builder-kairos` request if it still waits (a profile called `builder` already exists).
- Decide how agents finish tasks that have subtasks if the slice 2 rule is not what you want: subtasks are items with ids, and the carrier moves them among `todo`, `in_progress` and `in_review`; only the owner approves.

## How to resume ("continúa por donde lo dejaste")

Default execution mode is **native**: Claude does the tasks itself with `executing-plans` (the owner's user-level skill), then an independent review of the branch (the `reviewer` agent, once per slice). Subagent-driven only if the owner asks.

1. Read this file, then `CLAUDE.md`. Open the current plan in `docs/superpowers/plans/` only when you work on it. Open `RISKS.md` only before touching an area it lists.
2. Run `gh pr list` to see what the owner merged. Start every new task from `origin/main` in its own worktree (`git worktree add ../Kairos-wt/<ID> -b <branch> origin/main`). Check `git worktree list` first: the next free `BOOT-` number is the highest one in the branches plus one. Push with `git push -u origin <branch>`.
3. Rulings still in force: **pnpm only** for JavaScript/TypeScript, **uv** for Python (prefix `C:\Users\nebur\AppData\Local\Microsoft\WinGet\Links` on PATH when `uv` is not found); dev dependency `httpx2`, not `httpx`; TypeScript stays on 5.x (`openapi-typescript` crashes on 7); use Git Bash for `curl`; the project hooks block `npm`, force-push, `git add .` and `gh pr merge`; a test folder must never be called `http` or `mcp` (it shadows the library).
4. The stage 0 ledger (git-ignored scratch) is at `D:\FuckEstudios\Idiomas\Kairos-wt\stage0\.superpowers\sdd\2026-11-26-stage-0-foundations\progress.md`; it holds the deferred minor findings.
5. CI runs the steps of `check` in parallel jobs and the backend tests in four shards (BOOT-082); the required job is still `check`. A new step in `tools/check.py` needs a job in `ci.yml`: a test says so.
6. Update this file when the next block is done.
