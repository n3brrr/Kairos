# Stage 1, Slice 5: the owner's UI

**Date:** 2026-12-02 · **Status:** draft, waiting for the owner's approval · **Size:** a project (delivered in points) · **Parent:** [`2026-11-26-stage-1-decomposition-design.md`](2026-11-26-stage-1-decomposition-design.md), [`2026-11-26-kairos-design.md`](2026-11-26-kairos-design.md) §10, §11 · **Builds on:** slices 3 and 4 (REST, owner login, tokens, `/mcp`)

## 1. Intent and why

The owner needs a screen where they see what the agents are doing, decide what the agents ask of them, and move work around by hand. Until now the only doors are REST and `/mcp`. The point of this slice is that the owner can **supervise and steer** Kairos from the browser, so that slice 6 (dogfood) can start: the agents work from Kairos, the owner decides in the UI.

The owner asked for this to be built **a point at a time**, with a running server and a URL after each point (and Playwright screenshots) so they can react and steer, rather than one big delivery.

## 2. Goals, non-goals and anti-goals

**Goals**

- Three tabs: **Dashboard** (decisions waiting for the owner, simple statistics, a few more cards), **Kanban** (a list of projects; opening one shows that project's board, where the owner edits and moves tasks), **Others** (agents and tokens now; settings and the like later).
- **A move is saved the moment the card is dropped**, so an agent that reads the task over MCP right after sees the owner's move. A move the domain refuses puts the card back and says why.
- The owner can log in, log out and stay logged in across reloads.
- Dark theme; every string in the message catalog; colors and typography as replaceable theme tokens (the look is redesigned in stage 2).
- Types come only from the generated `schema.d.ts` (golden rule 4).

**Non-goals**

- The "mythological but simple" look, mockups, animations (stage 2).
- Server push (SSE) and offline data (stage 2 and never, design §11).
- Dependencies, hierarchy and date views, filters, search, a full dashboard (stage 2).
- Mobile layout. It is a desktop PWA.
- Epics on the board: there is no route that lists them yet, so the board shows tasks only (an epic's tasks keep their `parent_id`). Listing epics comes with the hierarchy views of stage 2.
- Any new permission or rule: the UI only calls the use cases that exist, as the owner.

**Anti-goals**

- A rule that lives only in the browser. The UI never decides whether a move is allowed: it asks the server and shows the answer (golden rule 1).
- A screen that shows a stale board as if it were current, so the owner moves a card an agent has just moved without knowing.
- A token visible after the moment it is issued, in the page, the URL, the logs or the browser's storage.

## 3. Constraints

- React + Vite + TypeScript, `pnpm` only, Biome, Vitest; the contract is generated from OpenAPI and never edited by hand; `python tools/check.py` stays the single check.
- The page is served by the same container as the API (`localhost`, `127.0.0.1` only). The session is the HttpOnly cookie of slice 3; every write sends `X-CSRF-Token`. Nothing secret goes to `localStorage`.
- The owner's real data is never touched while building: the demo server for the owner to look at runs on a scratch data folder.
- One PR, one purpose: each delivery point below is its own PR (or a small group), and the owner merges each.

## 4. Approaches

| Approach | Trade-off | Outcome |
|---|---|---|
| **A. Points, each a working vertical** (shell and login, then Kanban, Dashboard, task detail, Others), a demo URL after each | The owner steers early; every PR is small and verifiable. The shell is built before any real feature. | **Chosen by the owner** ("poco a poco", server up or screenshots after each point). |
| B. All screens at once, then show | One review, but a large PR and feedback arrives when changes are expensive. | Rejected. |
| C. Dashboard first, Kanban later | The first thing seen is read-only; the riskiest part (moves, refusals) is learned last. | Rejected: the Kanban is where the real-time and refusal behavior is hardest, so it goes second, right after the shell. |

## 5. The design

### 5.1 Delivery points (each ends with a URL and screenshots)

| # | Point | What the owner sees |
|---|---|---|
| 1 | **Shell** | Login page, the app frame with the three tabs (empty), dark theme, log out. Demo server running. |
| 2 | **Kanban** | Project list; a project board with the columns of the status table; create a task; drag to move; refusals and the override dialog. |
| 3 | **Dashboard** | "Needs you": approval requests and project proposals with approve/reject; simple statistics; blocked tasks. |
| 4 | **Task detail** | A panel from any card: fields (edit), criteria and evidence, subtasks, comments, history. |
| 5 | **Others** | Agents (list, register) and tokens (issue, shown once; revoke). Needs three new REST routes (§5.5). |
| 6 | **Activity** *(optional, the owner decides after seeing 1 to 5)* | A "recent activity" card on the Dashboard. Needs one new read route. |

The order is my proposal; the owner may reorder after any point. A point starts only when the previous one is merged.

### 5.2 The shell

- Routes: `/login`, `/` (Dashboard), `/kanban`, `/kanban/:projectId`, `/others`. An unknown path shows a not-found page; a direct load of any route works (the server already falls back to the SPA for `GET`).
- **Session:** on load, `GET /api/session` tells whether the cookie is valid and returns the CSRF token, kept in memory only. `401` anywhere sends the user to `/login`. Login is `POST /api/session`; logout `DELETE /api/session`. The lock after repeated failures (slice 3) is shown as a readable message with the wait time.
- **One API layer** wraps `openapi-fetch`: it adds the CSRF header to writes, turns the REST `Problem` body into a typed error (code, message, gates) and is the only place that knows about `401`.
- **Data:** a server-state cache (TanStack Query) with the board's lists polled while the tab is visible (§5.4). Errors are shown in place, never swallowed.
- **Theme:** CSS variables for color, spacing and type, one dark set; components use only the variables. **Messages:** `src/messages.ts` holds every string (a function where it has parameters).

### 5.3 Kanban

- `/kanban` lists the projects (title, area, status, task counts per column). Clicking one opens `/kanban/:projectId` with a link back. Projects are not created from here in this slice (the orchestrator proposes, the owner decides on the Dashboard).
- **Columns:** the seven stored statuses in order (Proposal, Backlog, Ready, In progress, In review, Done, Cancelled); Cancelled is collapsed by default. **Blocked is a badge**, not a column (design §6.3). A card shows title, priority, assignee, progress (criteria met of total), labels and blocked.
- **Moving:** drag a card to a column (and by keyboard). On drop the card moves at once and `POST /api/tasks/{id}/move` is sent. If the server answers with a refusal, the card returns and a message shows the code, the reason and the failed gates. Where the rule allows it (the owner may override a gate with a reason), the message offers **"Move anyway"** with a required reason, sent as `override_reason`. A move that needs a reason (for example releasing a task) asks for it first.
- **A stale drag is refused, never applied** *(my call, see §7)*: the move request carries the status the owner saw (`expected_status`). If an agent changed the task meanwhile, the server answers `409 stale` with the current task, the card jumps to where it really is and the owner is told, so the owner never silently overrides an agent's move.
- **Create:** a form (title, type, priority, description) creates a task in this project; the server makes the id. **Edit:** point 4 (detail panel) uses a new owner route to change fields (§5.5).

### 5.4 Real time, in the sense the owner asked for

"Real time" here means two things, and neither needs a push channel:

1. **The owner's moves are visible to agents immediately**: they are saved on drop, through the same use case agents read.
2. **The owner's screen follows the agents**: the board, Dashboard counts and approvals refetch every few seconds while the tab is visible, on tab focus and after every action of the owner; polling pauses while a card is being dragged. A "last updated" hint is shown. SSE replaces polling in stage 2 without changing the screens.

### 5.5 Backend additions (all thin, over existing use cases, owner only)

| Route | Use case | Why |
|---|---|---|
| `PATCH /api/tasks/{id}` (title, description, priority, labels, dates) | `TaskService.update_fields` | The owner edits a task (point 4). |
| `POST /api/tasks/{id}/comments` | `TaskService.comment` | Comments in the detail panel (point 4). |
| `POST /api/tasks/{id}/move` gains optional `expected_status` | `TaskService.move_task` plus a `stale` rejection | The stale-drag rule (§5.3). |
| `GET /api/tokens`, `POST /api/tokens` (`agent_id`, optional `via`), `POST /api/tokens/{id}/revoke` | `TokenService.list_tokens`, `issue`, `revoke` | Others (point 5). The secret is returned **once**, only by the issue response; the list never has it. |
| `GET /api/events?limit=` *(point 6 only)* | a new read query | Recent activity. |

Each route uses the edge types of `adapters/http/edges.py`, appears in the OpenAPI document and is covered by the existing structural tests (private by default, CSRF on writes, error contract). No other route is added: statistics and the project counts are computed in the client from `GET /api/tasks` and `GET /api/projects`, which is enough for a single owner's board and is revisited if it ever is not.

### 5.6 Dashboard (point 3)

- **Needs you:** pending approval requests (task title, who asked, the reason; approve or reject with an optional note) and pending project proposals (summary and files, like a pull request; approve or reject with a note). The count is also shown on the tab.
- **Statistics (simple, from the lists):** tasks per status, tasks per agent against its queue limit, how many are in review waiting for the owner, how many are blocked.
- **Blocked:** the blocked tasks and what blocks them.
- Anything else the owner asks for after seeing it.

### 5.7 Others (point 5)

- **Agents:** the registered profiles (kind, task types, projects, queue limit) and a form to register one.
- **Tokens:** per agent, the list (handle, `via`, created, last used, revoked); **Issue** (agent, optional `via`) shows the secret once in a dialog with a copy button and a clear "it cannot be shown again"; **Revoke** asks for confirmation. The secret is held in component state only and dropped when the dialog closes.

### 5.8 Tests and how each point is shown

- Vitest and Testing Library for components and the API layer (the `Problem` mapping, the CSRF header, the `401` redirect, the refusal and the stale cases of a drag). Backend routes get the same table-driven tests as slice 3 (private, CSRF, unknown field, refusal codes).
- **Showing the work:** after each point I start a demo server (backend on a scratch data folder with demo data, plus `pnpm dev`), give the URL, and take Playwright screenshots of the screens and states that changed. Playwright is a dev tool for this and for end-to-end tests; whether an end-to-end suite joins `check` is decided in the plan, and a new command is added to `CLAUDE.md` only when it exists and was run.

## 6. Decisions that are the builder's

Library choices within the stack (my picks, replaceable): `@tanstack/react-query` for server state, `wouter` for routing, `@dnd-kit` for dragging (pointer and keyboard), plain CSS with variables (no CSS framework: the look is redesigned in stage 2). The layout of each screen, the component tree, the demo seed (a scratch script, not a product command), and the polling interval (a few seconds).

## 7. My calls (not agreed; the owner may change them)

- **"Real time" is immediate saving plus polling**, not SSE (§5.4).
- **`expected_status` and a `409 stale` answer** on move, to protect the agent's work from a stale drag. It adds one rejection code and a small change to the REST error table; the domain's transition rules do not change.
- **Statistics and counts computed in the client**, no statistics endpoint.
- **Projects are not created from the Kanban tab**; the Dashboard decides proposals. A direct "new project" button is a later point if wanted.
- **Cancelled is collapsed**, and **Done** shows everything for now (no archive).
- **The order of the points**, and **activity** as an optional last point.
- **Tokens are issued from the UI as well as the local command**; the local command stays (it is the recovery path).
