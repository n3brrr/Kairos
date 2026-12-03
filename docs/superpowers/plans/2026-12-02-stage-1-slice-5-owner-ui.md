# Stage 1, Slice 5: the owner's UI Implementation Plan

> **Points 2 to 6 are replaced** by [`2026-12-03-stage-1-slice-5-ui-redesign.md`](2026-12-03-stage-1-slice-5-ui-redesign.md). Only point 1 (and 1b) of this file still describes what was built.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (native is the owner's default) or superpowers:subagent-driven-development to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The owner logs in and, from three tabs (Dashboard, Kanban, Others), sees the board, decides what the agents ask, moves and edits tasks (saved on drop), and manages agents and tokens, built one point at a time with a demo URL and screenshots after each.

**Architecture:** A React SPA on the existing generated client. One API layer (CSRF header, `Problem` mapping, `401` handling), a server-state cache with 5-second polling while the tab is visible, optimistic moves that roll back on refusal, and a theme of CSS variables. The backend gains thin owner routes over existing use cases (move with `expected_status`, edit, comments, tokens). Every point is its own PR.

**Tech Stack:** React 19, Vite, TypeScript 5.x, `@tanstack/react-query`, `wouter`, `@dnd-kit/core`, Vitest and Testing Library (`@testing-library/user-event`), Playwright (the `playwright` library, dev only), FastAPI and Pydantic on the backend.

**Spec:** [`../specs/2026-12-02-stage-1-slice-5-owner-ui-design.md`](../specs/2026-12-02-stage-1-slice-5-owner-ui-design.md), the owner-approved design (PR #34); also slice 3 (REST, login) and ADR-0003, ADR-0008.

## Global Constraints

- Five points, in order, each its own PR from `origin/main` after the previous one is merged: **1** shell and login (BOOT-031, Tasks 1 to 4), **2** Kanban (BOOT-032, Tasks 5 to 9), **3** Dashboard (BOOT-033, Tasks 10 and 11), **4** task panel (BOOT-034, Tasks 12 to 14), **5** Others (BOOT-035, Tasks 15 to 17). Point 6 (activity, Task 18) only if the owner asks. This plan is BOOT-030. After each point the owner may reorder or change the next ones: a change is a `Ruling:` in the ledger and an edit of this plan in the same PR.
- **After every point:** start the demo server (§ Demo server below), give the owner the URL, run `pnpm e2e` and give the screenshots. The point is not closed until that is done.
- Tabs and routes: `/login`, `/` (Dashboard), `/kanban`, `/kanban/:projectId`, `/others`; anything else is a not-found page. The tab names are **Dashboard**, **Kanban**, **Others**.
- Columns, in order: Proposal, Backlog, Ready, In progress, In review, Done, Cancelled (the stored statuses `proposed … cancelled`); **Cancelled collapsed by default**; blocked is a badge, never a column. A task is blocked while one of its `blocked_by` is open (not done or cancelled; an id the list does not know counts as open), as `domain/graph.py` counts it: `blocked_by` keeps every link, so never test its length. Use `openBlockers` from `src/api/blockers.ts` (Task 4b).
- The UI never decides whether a move is allowed: it sends it and shows the answer. A refusal returns the card to where the server says it is. `override_reason` is offered only for `gate_failed`.
- Polling: `5000` ms while the tab is visible (`refetchIntervalInBackground: false`), refetch on focus and after every owner action; paused while a card is being dragged.
- The session is the HttpOnly cookie; the CSRF token lives in memory only. **Nothing secret is ever in `localStorage`, `sessionStorage`, the URL, the query cache or a log.** A token secret exists only in the open dialog's state.
- Types come only from `src/api/schema.d.ts` (regenerate with `uv run --project backend python tools/gen_api_types.py`, never edit it). Every UI string is in `src/messages.ts`. Colors, spacing and type are CSS variables in `src/theme.css`; components use only the variables.
- `pnpm` only; `python tools/check.py` passes before each PR; commits end with the `Co-Authored-By` line; new commands are added to `CLAUDE.md` only after they exist and were run. Test folders and files must not be named `http` or `mcp`.
- Backend routes: owner only (`OwnerActor`), the edge types of `adapters/http/edges.py`, `Strict` bodies, listed in `PROBLEM_RESPONSES`-style contract tests, private by default and CSRF on writes (the existing structural tests must keep passing); no new permission rule.

## Demo server (used by every point)

Never the owner's real data. In a new, empty scratch folder `DEMO` (outside the repo): `uv run --project backend python tools/demo/seed.py --data-dir DEMO` (Task 4), then from `backend/`: `KAIROS_DATA_DIR=DEMO KAIROS_ALLOWED_ORIGINS='["http://localhost:5173"]' uv run uvicorn kairos.main:create_app --factory --port 8001`, and from `frontend/`: `KAIROS_API_TARGET=http://127.0.0.1:8001 pnpm dev`. The demo backend is on **8001**, never 8000, so neither the demo nor `pnpm e2e` can reach the real container (ruling of the point 1 review: an e2e run sends a wrong password, which against the real account would count toward its lock and enter its history). The owner opens `http://localhost:5173` and logs in with the demo password printed by the seed. Stop both processes when the owner is done.

## Review Focus

1. **A race on the board:** a poll answer that arrives while an optimistic move is in flight must not undo it; two drops in a row; a drop on the column the card is already in. (Task 6, Task 8.)
2. **A token secret anywhere but the dialog:** the query cache, storage, the URL, a re-render after closing, the list of tokens. (Task 17.)
3. **The session ends mid-use** (cookie expired, server restarted): any request answers `401` and the user lands on `/login` without a flash of stale data; a locked account (`429` with `Retry-After`) shows the wait. (Task 2, Task 3.)
4. **Odd addresses and empty data:** `/kanban/unknown`, `/kanban/a%2Fb`, a project with no tasks, a title of 10,000 characters, a board of 500 cards: a not-found page, an empty state, a truncated card, no crash. (Task 7, Task 8.)
5. **The server says no in a way the UI did not expect:** a `500`, a network failure, a body that is not a `Problem`: a readable message, the card back in place, nothing lost. (Task 2, Task 6.)

---

## File Structure

- Backend: `domain/decision.py` (`STALE`), `domain/approval.py` (`expected` in `decide_move_task`), `features/tasks/service.py`, `features/tasks/api.py` (move, edit, comments), `features/tasks/queries.py` (comments), `adapters/http/errors.py`, new `features/tokens/api.py`, `main.py` (include the router). Tests: `tests/domain/`, `tests/rest/`, `tests/tokens/`.
- Frontend: `src/theme.css`, `src/messages.ts`, `src/main.tsx`, `src/App.tsx`, `src/api/{client,problem,session,queries}.ts(x)`, `src/test/mockFetch.ts`, `src/features/{shell,login,kanban,dashboard,task,others}/…` (one folder per tab; components and their tests side by side). `frontend/e2e/run.mjs` (Playwright scenarios, output in `frontend/e2e/out/`, git-ignored).
- Tools: `tools/demo/seed.py` and `tools/tests/test_demo_seed.py`.
- Docs each PR: `CLAUDE.md` (new commands), `docs/STATUS.md`, `docs/bootstrap-tasks.md`.

---

# Point 1: the shell and login (BOOT-031)

### Task 1: Theme, messages, router and the frame

**Files:** modify `frontend/package.json` (via `pnpm add wouter @tanstack/react-query` and `pnpm add -D @testing-library/user-event`), `src/main.tsx`, `src/App.tsx`, `src/messages.ts`, `src/App.test.tsx`, `index.html` if needed; create `src/theme.css`, `src/features/shell/{Frame,NotFound}.tsx`, `src/features/shell/Frame.test.tsx`.

**Interfaces — Produces:** `Frame({children})` renders the app name, the three tabs as links (`Dashboard` to `/`, `Kanban` to `/kanban`, `Others` to `/others`) with `aria-current="page"` on the active one, and a log-out button slot (`onLogout?: () => void`); `NotFound()`; `messages.tabs = {dashboard, kanban, others}`, `messages.notFound`, `messages.logout`; CSS variables `--bg`, `--surface`, `--surface-2`, `--border`, `--text`, `--text-dim`, `--accent`, `--danger`, `--warn`, `--ok`, `--radius`, `--gap`, `--font`.

- [ ] **Step 1: Write the failing tests** in `Frame.test.tsx`: the three tabs are links with the catalog names; at `/kanban/p1` the Kanban tab has `aria-current="page"` and the others do not; an unknown path renders `messages.notFound`; no hardcoded string (the test reads names from `messages`). Replace the old health-check assertions in `App.test.tsx` with a render of the routed app at `/` showing the Dashboard tab active (keep `api.GET` untouched for now).
- [ ] **Step 2: Run** `pnpm test` from `frontend/`. Expected: FAIL (components missing).
- [ ] **Step 3: Implement** the files: `wouter`'s `Router`/`Route`/`Switch` and `Link`; a `QueryClientProvider` in `main.tsx` (default `retry: false` in tests via an exported `makeQueryClient()`); `theme.css` imported from `main.tsx`, one dark set; the frame is a plain flex layout. Keep `/api/health` out of the UI (the version moves to the footer later if wanted).
- [ ] **Step 4: Run** `pnpm test`, `pnpm lint`, `pnpm typecheck`. Expected: green. **Commit** `feat(ui): add the theme, router and the three-tab frame (BOOT-031)`.

### Task 2: The API layer and the session

**Files:** modify `src/api/client.ts`; create `src/api/problem.ts`, `src/api/session.tsx`, `src/test/mockFetch.ts`, `src/api/api.test.ts`, `src/api/session.test.tsx`.

**Interfaces — Produces:**
- `api` (existing `openapi-fetch` client) with middleware: every non-`GET` request gets `X-CSRF-Token` from `setCsrfToken(token: string | null)`; `onUnauthenticated(handler: () => void)` is called for any `401`.
- `class ApiProblem extends Error { status: number; code: string; gates: { code: string; message: string }[]; retryAfter: number | null }` and `unwrap<T>(result: Promise<{ data?: T; error?: unknown; response: Response }>): Promise<T>`: returns `data` or throws an `ApiProblem` built from a `Problem`, an `ApiErrorBody`, an `InvalidRequest`, or (any other body, a network error, a `5xx`) a generic `ApiProblem` with code `unexpected` or `network`.
- `SessionProvider` and `useSession(): { status: "loading" | "anonymous" | "authenticated"; login(password: string): Promise<void>; logout(): Promise<void> }`. On mount it calls `GET /api/session` (`200` sets the CSRF token and `authenticated`, `401` sets `anonymous`).
- `mockFetch(routes: Record<string, Reply | ((request: Request) => Reply)>): { calls: Request[]; restore(): void }` with keys like `"GET /api/tasks"`, `type Reply = { status?: number; json?: unknown; headers?: Record<string, string> }`; an unmatched call fails the test.

- [ ] **Step 1: Write the failing tests:** a write sends `X-CSRF-Token` and a read does not; a `409` `Problem` with gates becomes an `ApiProblem` with `code`, `status` and `gates`; a `429` keeps `retryAfter` from the `Retry-After` header; a `422` `InvalidRequest` becomes code `invalid_request` with the field names; a `500` with an HTML body and a thrown `fetch` become `unexpected` and `network`; any `401` calls the `onUnauthenticated` handler once and `session.status` becomes `anonymous`; `login` stores the CSRF token and a following write carries it; `logout` clears it and the status; nothing is written to `localStorage` or `sessionStorage` (assert both empty after login).
- [ ] **Step 2: Run** `pnpm test`. Expected: FAIL.
- [ ] **Step 3: Implement** as specified. The CSRF token is a module variable, never state that is persisted. The status code of the `Problem` decides `ApiProblem.status`.
- [ ] **Step 4: Run** `pnpm test`, `pnpm lint`, `pnpm typecheck`. Expected: green. **Commit** `feat(ui): add the API layer and the session (BOOT-031)`.

### Task 3: Login, guarded routes and logout

**Files:** create `src/features/login/LoginPage.tsx`, `src/features/login/LoginPage.test.tsx`; modify `src/App.tsx`, `src/messages.ts`, `src/features/shell/Frame.tsx`.

**Interfaces — Consumes:** `useSession`, `ApiProblem`, `mockFetch`, `Frame`. **Produces:** `App` routes: `status === "loading"` renders a neutral loading state (no tabs, no data), `anonymous` renders only `LoginPage` at any path (the path is kept, so the user returns to it after logging in), `authenticated` renders `Frame` with the routes and a log-out button wired to `logout`.

- [ ] **Step 1: Write the failing tests:** unauthenticated at `/kanban` shows the login form and no tab and no data request; a wrong password shows the message for `invalid_credentials` and keeps the form; a `429` shows `messages.locked(seconds)` with the `Retry-After` value; a good login lands on the same path with the CSRF token set; log out returns to the form; while `loading` nothing from the board is requested.
- [ ] **Step 2: Run** `pnpm test`. Expected: FAIL.
- [ ] **Step 3: Implement.** The form has a labelled password field, a submit button disabled while pending, and `autocomplete="current-password"`.
- [ ] **Step 4: Run** `pnpm test`, `pnpm lint`, `pnpm typecheck`. Expected: green. **Commit** `feat(ui): add login, guarded routes and logout (BOOT-031)`.

### Task 4: The demo seed, the Playwright runner and closing point 1

**Files:** create `tools/demo/seed.py`, `tools/tests/test_demo_seed.py`, `frontend/e2e/run.mjs`, `.gitignore` entry `frontend/e2e/out/`; modify `frontend/package.json` (`pnpm add -D playwright`; script `"e2e": "node e2e/run.mjs"`), `CLAUDE.md`, `docs/STATUS.md`, `docs/bootstrap-tasks.md`.

**Interfaces — Produces:** `python tools/demo/seed.py --data-dir PATH` (run as `uv run --project backend python tools/demo/seed.py --data-dir PATH`): creates the database, the owner with the password `demo-password-123` (printed), two projects (`kairos` Development, `lab` Research, one `paused`), an orchestrator `o1` and two agents `a1` and `a2` with scopes, about 14 tasks across every status (two blocked by a dependency, a Backlog task with criteria and a Backlog task with **no** criteria so that dragging it to Ready is refused, one in review with a pending delivery request, one cancelled, one with a very long title), a pending cancellation request, and one pending project proposal; it refuses a folder that already holds a database. `pnpm e2e` runs `e2e/run.mjs`: it takes `BASE_URL` (default `http://localhost:5173`) and `DEMO_PASSWORD`, runs the scenarios registered for the points built so far, saves one PNG per scenario step in `e2e/out/` and exits `1` on a failed assertion.

- [ ] **Step 1: Write the failing test** `test_demo_seed.py`: seeding a temp folder yields the owner, 2 projects, 3 profiles, tasks in all seven statuses, exactly one pending project proposal and two pending requests, and `verify_chain` is OK; seeding the same folder twice exits non-zero without changing it; the printed password is the documented one.
- [ ] **Step 2: Run** `uv run --project backend pytest tools/tests/test_demo_seed.py -q` from the repo root. Expected: FAIL.
- [ ] **Step 3: Implement** the seed through `RegistryService`, `TaskService` and `AuthService` as the owner (the same use cases as everything else; no raw SQL). Then write `e2e/run.mjs` with the point 1 scenario: open the app, assert the login form, log in, assert the three tabs, screenshot each tab, log out.
- [ ] **Step 4: Run** `python tools/check.py`. Expected: `check: OK`. Start the demo server, run `pnpm e2e` (install the browser once with `pnpm exec playwright install chromium`). Expected: exit `0` and PNGs in `frontend/e2e/out/`.
- [ ] **Step 5: Independent review** of the branch (fresh reviewer, Review Focus 3 and 5); fixes test-first; add the two commands to the `CLAUDE.md` table; rewrite `docs/STATUS.md`; push; open the PR; leave the demo server running and give the owner the URL and the screenshots. The owner merges.

---

# Point 1b: a read-only preview of the data (BOOT-037)

**Ruling (the owner, after seeing point 1):** the empty tabs show nothing of the demo data, so before point 2 each tab shows the data the server already has, read-only ("vista previa real"). It is its own PR, stacked on BOOT-031. Points 2 to 5 replace each preview with the real screen; the data hooks stay.

### Task 4b: The data hooks, the board fixtures and the three previews

**Files:** create `src/api/queries.ts` and `src/api/queries.test.tsx`, `src/api/blockers.ts` (`statusesOf`, `openBlockers`), `src/test/board.ts` (typed fixtures shaped like the demo seed and the `mockFetch` routes that serve them), `src/features/shell/Loaded.tsx`, `src/features/dashboard/DashboardPreview.tsx`, `src/features/kanban/ProjectsPreview.tsx`, `src/features/others/AgentsPreview.tsx` and a test beside each; modify `src/App.tsx`, `src/messages.ts`, `src/theme.css`, the tests that render a logged-in app (they now serve the board routes), `frontend/e2e/run.mjs`, docs.

**Interfaces — Produces:** `POLL_MS = 5000`; `useProjects()`, `useTasks()`, `useAgents()`, `useApprovals()`, `useProposals()` with query keys `["projects"]`, `["tasks"]`, `["agents"]`, `["approvals"]`, `["proposals"]`: each a `GET` through `unwrap`, polled every `POLL_MS` while the tab is visible and refetched on focus (Task 6 adds `usePolling` and `useMoveTask`; Task 10 reuses the last two). `STATUS_ORDER` (the seven statuses in column order). `Loaded({query, children})`: a loading line until the first answer, a catalog error if there is none, the data otherwise, plus a "could not refresh" line when a later poll fails. The previews: **Dashboard**: "Needs you" (each pending request with the task title, kind, who asked and the reason; each pending proposal with its kind, project and summary; or "Nothing needs you"), tasks per status and the blocked count (open blockers only). A change-status proposal also shows the status it asks for. **Kanban** (`/kanban`): per project its title, area and status, the count per column and its tasks (title truncated with the full title in `title`, id, priority, status, assignee, "Blocked by …"). **Others**: each agent (id, kind, task types, projects, queue limit; an empty list reads "none", because it allows nothing). Every preview says it is a read-only preview; every string is in the catalog.

- [ ] **Step 1: Write the failing tests:** each hook asks its route and polls again after `POLL_MS`; each preview renders the fixtures (titles, counts, the blocked task, the long title with its `title` attribute), its empty state and its error; a failed poll after data keeps the data and says it could not refresh.
- [ ] **Step 2: Run** `pnpm test`. Expected: FAIL. **Step 3: Implement. Step 4: Run** the three commands. **Commit** `feat(ui): preview the board's data in the three tabs (BOOT-037)`.
- [ ] **Step 5:** add an e2e scenario `preview` (log in, assert seeded content on each tab, screenshots); `python tools/check.py`; the demo; `pnpm e2e`; a focused review; docs; push; PR; demo URL and screenshots. The owner merges after BOOT-031.

---

# Point 2: the Kanban (BOOT-032)

### Task 5: The stale move (backend)

**Files:** modify `backend/src/kairos/domain/decision.py`, `domain/approval.py`, `features/tasks/service.py`, `features/tasks/api.py`, `adapters/http/errors.py`; tests `tests/domain/test_approval*.py` (the file that tests `decide_move_task`), `tests/rest/test_tasks_api.py`, `tests/rest/test_errors.py`; regenerate `frontend/src/api/schema.d.ts`.

**Interfaces — Produces:** `RejectionCode.STALE = "stale"`, answered `409`; `decide_move_task(..., expected: Status | None = None)` refuses first with `STALE` ("The task is now in <status>; reload.") when `expected` is not `None` and differs from `task.status`; `TaskService.move_task(..., expected: Status | None = None)`; `MoveRequest.expected_status: Status | None = None`. MCP tools do not pass it.

- [ ] **Step 1: Write the failing tests:** domain: `expected` equal passes through to the normal decision, different gives `STALE` with the task unchanged and no events, `None` keeps today's behavior (a table over every status pair); REST: a move with a wrong `expected_status` answers `409` with code `stale` and writes nothing (event count unchanged), the right one moves; the exhaustive test of `_STATUS` names `stale`; the contract test sees `409` for `move_task`.
- [ ] **Step 2: Run** `uv run pytest tests/domain tests/rest -q` from `backend/`. Expected: FAIL.
- [ ] **Step 3: Implement** it. **Step 4: Run** `uv run pytest -q`, `uv run pyright`, `uv run ruff check --config pyproject.toml . ../tools`, and `uv run --project backend python tools/gen_api_types.py` from the repo root. Expected: green, `schema.d.ts` updated. **Commit** `feat(tasks): refuse a move made from a stale status (BOOT-032)`.

### Task 6: The data hooks and the optimistic move

**Files:** modify `src/api/queries.ts` and `src/api/queries.test.tsx` (they exist since Task 4b: add the pause, and pass the query's `signal` to `api.GET` so a cancel aborts the request); create `src/features/kanban/useMoveTask.ts`, `src/features/kanban/useMoveTask.test.tsx`.

**Interfaces — Produces:** `POLL_MS = 5000`; `useProjects()`, `useTasks()`, `useAgents()` (from Task 4b; query keys `["projects"]`, `["tasks"]`, `["agents"]`, each polling at `POLL_MS` unless `pausePolling` is set through `usePolling().pause()/resume()`); `useMoveTask()` returning `move(taskId: string, to: Status, options?: { reason?: string; overrideReason?: string }): Promise<MoveResult>` with `type MoveResult = { ok: true } | { ok: false; problem: ApiProblem; canOverride: boolean; needsReason: boolean }`. `move` takes `from` from the cached task, cancels in-flight `["tasks"]` queries, writes the task's new status into the cache at once, sends `POST /api/tasks/{id}/move` with `to`, `expected_status: from` and the options, and on success replaces the task with the response; on any failure restores the cache and, for `stale`, invalidates `["tasks"]`; `canOverride` is true only for `gate_failed`, `needsReason` only for `reason_required`.

- [ ] **Step 1: Write the failing tests** (with `mockFetch`): a good move shows the new status before the server answers and keeps it after; a `gate_failed` restores the old status and returns `canOverride: true` with the gates; a `reason_required` returns `needsReason`; a `stale` restores, invalidates and refetches; a `500` and a network error restore and return an `unexpected`/`network` problem; **a poll answer older than the move does not undo it** (resolve a held `GET /api/tasks` after the move started); two moves in a row both apply in order; a move to the same status sends nothing; polling stops while paused and resumes after.
- [ ] **Step 2: Run** `pnpm test`. Expected: FAIL. **Step 3: Implement** with React Query `useMutation` and `cancelQueries`. **Step 4: Run** `pnpm test`, `pnpm lint`, `pnpm typecheck`. Expected: green. **Commit** `feat(ui): add the data hooks and the optimistic move (BOOT-032)`.

### Task 7: The project list and the routes

**Files:** create `src/features/kanban/ProjectList.tsx`, `ProjectList.test.tsx`, `KanbanPage.tsx`; modify `src/App.tsx`, `src/messages.ts`.

**Interfaces — Produces:** `/kanban` renders `ProjectList`: one card per project (title, area, status, and the count of tasks in each column) linking to `/kanban/:projectId`; `/kanban/:projectId` renders `KanbanPage`, which shows the not-found page for an id that is not a known project (including `a%2Fb`) and otherwise a header with a "back to projects" link and the board (Task 8).

- [ ] **Step 1: Write the failing tests:** the projects and their counts from `GET /api/projects` and `GET /api/tasks`; an empty list shows the empty state; clicking a project navigates; `/kanban/nope` and `/kanban/a%2Fb` show not-found; the list refetches on the poll. **Step 2: Run** `pnpm test`. Expected: FAIL. **Step 3: Implement. Step 4: Run** the three commands. **Commit** `feat(ui): add the Kanban project list (BOOT-032)`.

### Task 8: The board, the cards and the drag

**Files:** create `src/features/kanban/{Board,Column,Card,MoveDialog}.tsx`, their tests; modify `package.json` (`pnpm add @dnd-kit/core`), `src/messages.ts`, `src/features/kanban/KanbanPage.tsx`.

**Interfaces — Consumes:** `useTasks`, `useMoveTask`, `usePolling`. **Produces:** `Board({projectId})`: the seven columns with counts, cards of that project's tasks only; a card shows title (truncated with the full title in `title`), priority, assignee, `criteria met/total`, labels and a `Blocked` badge when `blocked_by` is not empty; Cancelled collapsed with a control to open it. Dragging (pointer and keyboard, with an announced label) calls `onDrop(taskId, to)` which pauses polling during the drag and calls `move`; a refusal opens a message bar with the code, the reason and the failed gates; `MoveDialog` asks for a **reason** when `needsReason` and offers **Move anyway** with a required reason when `canOverride`, which retries with `overrideReason`.

- [ ] **Step 1: Write the failing tests:** columns and counts follow the statuses; a card of another project is not shown; a blocked card has the badge; a drop on another column moves it at once; dropping on its own column sends nothing; a `gate_failed` drop returns the card and shows the gates and **Move anyway**, which refuses an empty reason and then retries with `override_reason`; a `reason_required` asks first; a `stale` shows the "changed meanwhile" message and the card at the server's place; Cancelled is collapsed until opened; an empty board shows the empty state; a 10,000-character title does not widen the card (the `title` attribute holds the full text); 500 cards render. The drop is tested through the exported `onDrop` seam; real dragging is covered by Task 9.
- [ ] **Step 2: Run** `pnpm test`. Expected: FAIL. **Step 3: Implement** with `@dnd-kit/core` (`DndContext`, `useDraggable`, `useDroppable`, pointer and keyboard sensors). **Step 4: Run** the three commands. **Commit** `feat(ui): add the Kanban board and the drag (BOOT-032)`.

### Task 9: Create a task, the drag scenario and closing point 2

**Files:** create `src/features/kanban/NewTaskForm.tsx` and its test; modify `src/features/kanban/Board.tsx`, `frontend/e2e/run.mjs`, `CLAUDE.md`, `docs/STATUS.md`, `docs/bootstrap-tasks.md`.

**Interfaces — Produces:** `NewTaskForm({projectId, onCreated})`: title (required), type (`Identifier`), priority, description; sends `POST /api/tasks` (the server makes the id) and the new card appears in Proposal or the status the server gives; a refusal is shown, never swallowed.

- [ ] **Step 1: Write the failing tests:** a valid form creates and shows the card; a blank title is refused before sending; a server `422` shows the field message; the submit is disabled while pending. **Step 2: Run. Step 3: Implement. Step 4: Run** the three commands.
- [ ] **Step 5: Add the e2e scenario** to `e2e/run.mjs`: log in, open a project, create a task, **drag a card with the real mouse** from Backlog to Ready and assert through `GET /api/tasks/{id}` that its status is `ready` (a refusal case: drag a card with no criteria to Ready and assert the card is back and the message is shown), screenshot each step. Run `python tools/check.py` (expected `check: OK`), the demo server and `pnpm e2e` (expected exit `0`).
- [ ] **Step 6: Independent review** (Review Focus 1, 4, 5), fixes test-first, `CLAUDE.md` note on the demo flow if it changed, `docs/STATUS.md`, push, PR, demo URL and screenshots to the owner. The owner merges.

---

# Point 3: the Dashboard (BOOT-033)

### Task 10: "Needs you": approvals and proposals

**Files:** create `src/features/dashboard/{DashboardPage,NeedsYou,ApprovalItem,ProposalItem}.tsx` and tests; modify `src/api/queries.ts`, `src/features/shell/Frame.tsx`, `src/messages.ts`.

**Interfaces — Consumes:** `useApprovals()` and `useProposals()` (from Task 4b, polled). **Produces:** `NeedsYou` lists each approval (task title from `useTasks`, kind, who asked, the reason) with **Approve** and **Reject** and an optional note (`POST /api/approvals/{task_id}/resolve`), and each proposal (project, kind, summary, files, target status) with the same two actions (`POST /api/proposals/{id}/resolve`); a refusal is shown in place; resolved items leave the list; the Dashboard tab shows the count of pending items as a badge.

- [ ] **Step 1: Write the failing tests:** items render with the task title and the reason; approve sends `approve: true` with the note and removes the item; a `409 request_not_pending` (someone decided first) shows the message and refetches; empty queues show "nothing needs you"; the badge equals approvals plus proposals and updates on the poll. **Step 2: Run. Step 3: Implement. Step 4: Run** the three commands. **Commit** `feat(ui): add the decisions queue to the Dashboard (BOOT-033)`.

### Task 11: Statistics, blocked tasks and closing point 3

**Files:** create `src/features/dashboard/{Stats,Blocked}.tsx` and tests; modify `DashboardPage.tsx`, `e2e/run.mjs`, docs.

**Interfaces — Produces:** `Stats` computes from `useTasks` and `useAgents`: tasks per status, per agent the queue used against `queue_limit` (statuses `ready` and `in_progress` only, as the domain counts), how many are in review, how many blocked; `Blocked` lists blocked tasks with the ids that block them (linking to their project board).

- [ ] **Step 1: Write the failing tests** with a fixed set of tasks and agents: exact counts, the queue ratio, an agent with nothing, zero tasks (all zeros, no division by zero), a task blocked by an unknown id. **Step 2: Run. Step 3: Implement. Step 4: Run** the three commands.
- [ ] **Step 5:** extend `e2e/run.mjs` (approve the seeded request and assert the task left review, resolve the seeded proposal and assert the project exists; screenshots). Run `python tools/check.py` and `pnpm e2e`.
- [ ] **Step 6: Independent review**, fixes, docs, push, PR, demo URL and screenshots. The owner merges.

---

# Point 4: the task panel (BOOT-034)

### Task 12: Edit and comment routes (backend)

**Files:** modify `features/tasks/api.py`, `features/tasks/queries.py`; tests `tests/rest/test_tasks_api.py` (or a new `test_task_edit_api.py`); regenerate the types.

**Interfaces — Produces:** `PATCH /api/tasks/{id}` with `UpdateTaskRequest(Strict)`: optional `title: CleanText`, `description: FreeText`, `priority: Priority`, `labels: Labels`, `start_date: date | None`, `due_date: date | None`, `recurrence: CleanText | None`; only the fields present in `model_fields_set` are sent to `TaskService.update_fields`; answers `TaskResponse`. `POST /api/tasks/{id}/comments` with `CommentRequest(Strict){ text: LongText }` calling `TaskService.comment`, answering `TaskResponse`. `GET /api/tasks/{id}/comments` answering `list[CommentResponse]` (`author`, `text`, `at`, oldest first) through a new `TaskQueries.comments(actor, task_id)` that applies the same visibility as `get_task` (not found otherwise).

- [ ] **Step 1: Write the failing tests:** a patch changes only the sent fields and writes one `fields_updated` event; an empty body, an unknown field (`id`, `created_by`, `status`), a blank title, and a 51-label list are refused (`422`) writing nothing; a patch on a closed task keeps the domain's answer; clearing a date with `null` works while omitting it leaves it; a comment is stored and listed in order; a comment of 50,001 characters and a lone surrogate are refused; an unknown task is `404` for all three; private and CSRF structural tests cover the new routes. **Step 2: Run** `uv run pytest tests/rest -q`. Expected: FAIL. **Step 3: Implement. Step 4: Run** `uv run pytest -q`, `uv run pyright`, `uv run ruff check --config pyproject.toml . ../tools`, regenerate the types. **Commit** `feat(tasks): add the owner's edit and comment routes (BOOT-034)`.

### Task 13: The panel

**Files:** create `src/features/task/{TaskPanel,TaskFields,Comments,History}.tsx` and tests; modify `Card.tsx` (open on click or Enter), `src/messages.ts`, `src/api/queries.ts` (`useTask(id)`, `useComments(id)`, `useHistory(id)`).

**Interfaces — Produces:** a side panel opened from a card (the URL gains `?task=<id>`, closing removes it): the fields with inline edit (title, description, priority, labels, dates), criteria with their evidence, subtasks with their status, `blocked_by`, assignee, the delivery summary, comments with an add box, and the history (type, actor, `via`, time, reason). A save sends only the changed fields; a refusal is shown beside the field and the old value stays.

- [ ] **Step 1: Write the failing tests:** opening shows every section from the three queries; editing a title sends `PATCH` with only `title`; a refused edit keeps the value and shows the message; adding a comment appends it and clears the box; a blank comment is not sent; the history lists newest first with `via`; an unknown `?task=` id shows not-found inside the panel; Escape closes. **Step 2: Run. Step 3: Implement. Step 4: Run** the three commands. **Commit** `feat(ui): add the task panel (BOOT-034)`.

### Task 14: Closing point 4

- [ ] **Step 1:** extend `e2e/run.mjs` (open a card, edit its title, add a comment, assert both through the API, screenshot). **Step 2:** `python tools/check.py` (`check: OK`), demo server, `pnpm e2e` (exit `0`). **Step 3:** independent review (Review Focus 4, 5), fixes test-first, docs, push, PR, demo URL and screenshots. The owner merges.

---

# Point 5: Others, agents and tokens (BOOT-035)

### Task 15: Token routes (backend)

**Files:** create `features/tokens/api.py`; modify `main.py` (include the router); tests `tests/tokens/test_tokens_api.py` (the folder's own `conftest.py` exists) and the structural tests in `tests/rest`; regenerate the types.

**Interfaces — Produces:** `GET /api/tokens` → `list[TokenResponse]` (`id`, `agent_id`, `via`, `created_at`, `last_used_at`, `revoked_at`; **no secret, no hash**); `POST /api/tokens` with `IssueTokenRequest(Strict){ agent_id: Identifier, via: Identifier | None = None }` → `IssuedTokenResponse` (`token_id`, `agent_id`, `via`, `secret`) with `Cache-Control: no-store`; `POST /api/tokens/{token_id}/revoke` → `TokenResponse`. All through `TokenService` as the owner; a `Rejected` becomes the usual `Problem`.

- [ ] **Step 1: Write the failing tests:** issuing returns a `kai_…` secret that authenticates on `/mcp`; the list never contains the secret or its hash (search the whole body for the secret and for `hash`); a second active token for the same agent and `via` is `409`; an unknown agent is `404`/`422` as the service says; revoking ends `/mcp` access on the next request; the secret is in no event payload; `no-store` is on the issue response; private and CSRF and unknown-field structural tests cover the three routes. **Step 2: Run** `uv run pytest tests -q`. Expected: FAIL. **Step 3: Implement. Step 4: Run** the full backend commands and regenerate the types. **Commit** `feat(tokens): add the owner's token routes (BOOT-035)`.

### Task 16: Agents

**Files:** create `src/features/others/{OthersPage,AgentList,RegisterAgentForm}.tsx` and tests; modify `src/api/queries.ts` (`useRegisterAgent()`, a mutation that refetches `["agents"]`), `src/messages.ts`, `src/App.tsx`.

**Interfaces — Produces:** `/others` with an **Agents** section: each profile (id, kind, task types, projects, queue limit); **Register agent** (id, kind, task types, projects, queue limit) sending `POST /api/agents`; a refusal (`already_exists`, `field_not_allowed`) is shown; the list refetches.

- [ ] **Step 1: Write the failing tests:** the list renders; a valid registration adds the row; `queue_limit` of `0` or above `1000` is refused before sending and by the server message; a duplicate id shows `already_exists`. **Step 2: Run. Step 3: Implement. Step 4: Run** the three commands. **Commit** `feat(ui): add the agents section to Others (BOOT-035)`.

### Task 17: Tokens and closing point 5

**Files:** create `src/features/others/{TokenList,IssueTokenDialog}.tsx` and tests; modify `src/api/queries.ts` (`useTokens()` polled, `useIssueToken()` and `useRevokeToken()` mutations; `useIssueToken` never writes the secret into the cache), `OthersPage.tsx`, `e2e/run.mjs`, docs.

**Interfaces — Produces:** a **Tokens** section: per token the handle, agent, `via`, created, last used and state; **Issue token** (agent chosen from the list, optional `via`) opens a dialog that shows the secret once with a **Copy** button and "It cannot be shown again"; **Revoke** asks for confirmation. The secret exists only in the dialog's component state (not in the query cache, storage or URL) and is dropped when the dialog closes.

- [ ] **Step 1: Write the failing tests:** issuing shows the secret in the dialog and the list shows the new handle and never the secret; after closing, the secret is nowhere in the document, in `localStorage`, in `sessionStorage` or in the query cache (inspect `queryClient.getQueryCache()`); reopening shows nothing; a second active token for the same agent and `via` shows the `409` message; revoking asks, then marks the row revoked; copying uses the clipboard and says so. **Step 2: Run. Step 3: Implement. Step 4: Run** the three commands.
- [ ] **Step 5:** extend `e2e/run.mjs` (issue a token, assert it authenticates on `/mcp` with a raw request and is absent from `GET /api/tokens`, revoke it and assert `401`; screenshots). `python tools/check.py` and `pnpm e2e`.
- [ ] **Step 6: Independent review** (Review Focus 2 first), fixes test-first, docs (STATUS: slice 5 done, next slice 6), push, PR, demo URL and screenshots. The owner merges.

---

# Point 6 (only if the owner asks): activity

### Task 18: Recent activity

- [ ] `GET /api/events?limit=` (`1..200`, newest first, the same `EventResponse` as the task history, no hash) through a new query, tested like the other reads; a **Recent activity** card on the Dashboard (type, actor and `via`, task, time) from `useEvents()`, polled; an e2e step. Written as its own mini-plan when the owner asks.
