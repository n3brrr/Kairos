# Plan

Work planned in text. The `sync-plan` skill, run by the `builder`, proposes new entries to Kairos and copies each status back. **Once an entry has an id, the board is the truth:** editing its text, status or checkboxes here changes nothing in Kairos. This file changes through a pull request, so it lags behind the app.

Write a new entry without an id, like this (`type`: `bug`, `feature`, `chore` or `research`; `priority`: `P0` to `P3`; `epic:` is optional and takes an epic id):

```markdown
## Show the open blockers from the server
- type: feature · priority: P2

Why and what, in a few lines.

- [ ] A verifiable criterion.
```

After the sync its heading reads `## KAI-3 · Show the open blockers from the server` and the second line ends with `· status: proposed`. A title cannot contain ` · `, which separates the id from it.

## KAI-1 · Settle the task page's three differences from the mockup
- type: chore · priority: P2 · status: proposed

**Moot since [ADR-0013](docs/adr/0013-dashboard-is-the-reference-design.md):** the mockup is no longer the reference. Do not start it.

The point 6 design audit found three places where the task page departs from the owner's mockup: section headings at weight 500 instead of 600, property icons the mockup does not draw, and a request banner whose border is blue instead of `--line`. They wait for the owner's ruling (`docs/STATUS.md`, "Waiting on the owner"). This task applies the ruling, one way or the other, and pins it so it stays.

- [ ] The owner's ruling on each of the three is written in `docs/superpowers/specs/2026-12-03-stage-1-slice-5-ui-redesign-design.md` §9.
- [ ] Section headings, property icons and the request banner follow that ruling, and a test (`frontend/src/theme.test.ts` or one beside the page) fails if any of the three is reverted.
- [ ] `python tools/check.py` exits `0`.

## KAI-2 · Reserve the ids `owner` and `system` in every way an agent is registered
- type: bug · priority: P2 · status: proposed

`RESERVED_IDS` is enforced only at the access door (`domain/access.py`). The owner's `POST /api/agents` and the orchestrator's `orchestrator_register_agent` still accept them, so an agent called `owner` would show its comments as "You" on the task page.

- [ ] A table-driven test shows `POST /api/agents` and `orchestrator_register_agent` refuse `owner` and `system` with the same problem code the access door uses, and register nothing.
- [ ] The refusal lives in `domain/`; the access door, the REST route and the MCP tool all call it (no second copy of the set).
- [ ] `uv run pytest -q` and `uv run pyright` pass in `backend/`.

## KAI-3 · Fix the login lock countdown after a long wait
- type: bug · priority: P3 · status: proposed

`useSecondsUntil` in `frontend/src/features/login/LoginPage.tsx` keeps a stale "now", so after a long wait on the login page the lock countdown shows a wrong number for one frame. Its test can also fail under load.

- [ ] A test with a fake clock that jumps past the end of the lock shows no wrong number in any frame and then the unlocked form.
- [ ] The countdown reads the clock when it renders or on every tick, not a value captured earlier.
- [ ] `pnpm test` and `pnpm typecheck` pass in `frontend/`, and that test passes 20 runs in a row.

## KAI-4 · Compare a task's expected status by value, not identity
- type: bug · priority: P3 · status: proposed

`domain/approval.py:63` checks `expected is not task.status`. It works while statuses are enum singletons, but a status rebuilt from a string would be refused as "changed meanwhile" when nothing changed.

- [ ] A test passes an expected status equal to the task's but not the same object and gets no stale refusal; a different status still gets it.
- [ ] The comparison is `!=`.
- [ ] `uv run pytest -q` and `uv run pyright` pass in `backend/`.

## KAI-5 · Filter the board by subtask progress
- type: feature · priority: P2 · status: proposed

**Belongs to stage 2: do not start it while stage 1 is open** (`docs/ROADMAP.md`).

Stage 2 (`docs/ROADMAP.md`) still lacks the board filters by subtask status and progress. First slice: progress only, in the three views, through the existing filter menu and the progress the cards already derive in `frontend/src/api/derive.ts`.

- [ ] The filter menu offers "No subtasks", "Not started", "In progress" and "Complete"; each keeps exactly the matching tasks in the board, table and by-agent views.
- [ ] The choice is kept in the address like the other filters and survives a reload.
- [ ] Every new string is in the message catalog, and a test covers each option with a fixture that has all four kinds of task.
- [ ] `python tools/check.py` exits `0`.

## KAI-6 · Decide how live updates reach the page
- type: research · priority: P2 · status: proposed

**Belongs to stage 2: do not start it while stage 1 is open** (`docs/ROADMAP.md`).

Stage 2 promises live updates (SSE) in place of the 5 s polling. Before any code, compare Server-Sent Events with keeping the poll behind a shared invalidation signal, against what exists: one process, SQLite, the `events` log, the session cookie and the loopback-only port. The result is an ADR and a short spec.

- [ ] An ADR in `docs/adr/` (made with the `new-adr` skill) names the choice, the options refused and why, and what happens when the stream drops.
- [ ] The spec says which event types are pushed, how the stream is authenticated and checked for `Origin`, and that it carries nothing beyond what the owner's reads already return.
- [ ] `docs/ROADMAP.md` links the ADR.
- [ ] `python tools/check.py` exits `0`.

## Read tasks in a fixed number of queries and without the write lock
- type: chore · priority: P1

`TaskRepository.list_tasks` loads each task with its own `get` (about five queries per task), and every read opens `BEGIN IMMEDIATE`, so the board's 5 s polling queues behind writers. Fix both in one pull request, no change of what any route or tool returns.

- [ ] A test counts the SQL statements `TaskQueries.list_tasks` runs for 50 tasks with criteria, evidence, subtasks and dependencies and shows a small constant (at most 6), with the same result as before for every status, assignee and priority filter.
- [ ] Reads use a plain `BEGIN` (WAL): a test shows a read succeeds while another connection holds an open write transaction, and a write still takes the lock first.
- [ ] `docs/RISKS.md` loses its line about reads taking the write lock.
- [ ] `uv run pytest -q` and `uv run pyright` pass in `backend/`, and `python tools/check.py` exits `0`.

## Make status times and task saves cost what changed
- type: chore · priority: P1

`latest_times` reads every event of a type for the given tasks and keeps the last in Python, so the Dashboard's and the board's `status_since` get slower as the history grows; `TaskRepository.save` deletes and reinserts all of a task's evidence (up to 50,000 characters each) on every move. The [short design](docs/superpowers/specs/2026-12-22-status-times-and-saves-design.md) waits for the owner's approval; then do both in one pull request.

- [ ] `latest_times` asks the database for one row per task (the newest event) and returns the same dates as before; a test with 1,000 status events for one task reads one row.
- [ ] Saving a task whose evidence did not change runs no `DELETE` or `INSERT` on `evidence`; a test counts the statements, and a test shows an added, edited and removed piece of evidence is still saved exactly.
- [ ] The short design is committed and approved by the owner before the code.
- [ ] `uv run pytest -q` and `uv run pyright` pass in `backend/`, and `python tools/check.py` exits `0`.
