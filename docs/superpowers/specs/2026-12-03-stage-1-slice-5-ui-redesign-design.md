# Stage 1, Slice 5: the owner's UI, rebuilt on the mockup

**Date:** 2026-12-03 · **Status:** approved by the owner (2026-12-03) · **Size:** a project (delivered in points) · **Task:** BOOT-038 · **Amends:** [`2026-12-02-stage-1-slice-5-owner-ui-design.md`](2026-12-02-stage-1-slice-5-owner-ui-design.md) · **Mockup:** [Kairos UI, glass + Notion structure](https://claude.ai/artifact/9wRbhdCXkByuxBH7E6tjgK) (version `1796306659-602d`; boards Dashboard, Kanban, Task page, Others, Login, Foundations)

Where this document and the 2026-12-02 design disagree, this one wins. Everything the older design says and this one does not change stays in force (session, API layer, polling, stale moves, tokens shown once, anti-goals).

## 1. Intent and why

The owner drew the UI they want and asked for **all of it** ("the complete B"): not only its look but every view and function it shows. The result should look like the mockup, screen by screen, on the owner's real data.

This pulls the visual redesign, and part of the stage 2 board and dashboard, into stage 1. The price is that dogfood (slice 6) starts later. The owner chose that.

## 2. Goals, non-goals and anti-goals

**Goals**

- Each screen matches its board in the mockup at 1440 px wide: layout, colors, type, spacing, components and wording.
- Every control the mockup shows works, except the differences listed in §6.
- The numbers and texts on screen come from the server's data. Nothing from the mockup's sample data is hardcoded.

**Non-goals**

- Server push (SSE), offline data, mobile layout. The layout must not break between 1024 px and 1920 px.
- A settings page: "Settings" is shown disabled with "Later", as drawn.
- Creating or editing epics, adding dependencies and assigning agents from the UI: the mockup has no control for them.
- A light theme.

**Anti-goals**

- A control that looks alive and does nothing.
- A rule that lives only in the browser (golden rule 1). Views, filters, sorting and search only read.
- A number that looks authoritative and is guessed. If the server cannot give it, it is not shown.
- A request to a third party from the running app (fonts included).

## 3. Constraints

Those of the 2026-12-02 design. In addition: plain CSS with variables (no CSS framework); every string in `src/messages.ts`; Inter and JetBrains Mono are **self-hosted** (`@fontsource` packages, added with `pnpm`), not loaded from Google; no domain rule changes and no database migration.

## 4. Approaches

| Approach | Trade-off | Outcome |
|---|---|---|
| **A. The look first, then each point built on it with its mockup extras** | One extra point before the Kanban; nothing is built twice and every demo already looks right. | **My pick** (the owner asked me to plan it; they can change it when approving). |
| B. Finish the planned points in the current style, restyle at the end | Functions arrive sooner, but every screen is built and tested twice. | Rejected. |
| C. All the screens first with sample data, wire them later | The whole look is visible at once, but it ships controls that do nothing and a very large PR. | Rejected. |

## 5. The design

### 5.1 Foundations

| Token | Value |
|---|---|
| Ground | `#0B0C10`, with two fixed radial glows: violet `rgba(94,92,230,.30)` top left, teal `rgba(48,176,199,.18)` bottom right |
| Glass | fill `rgba(255,255,255,.055)`, 1 px stroke `rgba(255,255,255,.09)`, blur 28 px, saturate 160 %, inset top light `rgba(255,255,255,.07)`, shadow `0 24px 60px rgba(0,0,0,.35)` |
| Text / dim | `#F5F5F7` / `rgba(235,235,245,.62)` |
| Accent | `#0A84FF` |
| Status (dot; chip text) | Proposal `#BF5AF2`; `#D48CFF` · Backlog `#8E8E93` · Ready `#64D2FF` · In progress `#0A84FF`; `#4DA3FF` · In review `#FF9F0A`; `#FFB340` · Done `#30D158` · Cancelled `#636366` |
| Priority | P0 `#FF6961` · P1 `#FFB340` · P2 `#64D2FF` · P3 dim, each on its tint |
| Radii | chip 6, field 12, panel 18, sidebar 20, pill 999 |
| Type | Inter: page title 38/700, section 20/600, card heading 15/600, body 14, label 11/600 caps. JetBrains Mono for ids, handles and hashes. |

- One level of blur: sidebar, panels and floating bars. Cards inside a panel use fill only.
- *(My call)* The primary button is filled with `#0071E3`, not `#0A84FF`: white 13 px text on the mockup's blue has a contrast of about 3.7:1, under the 4.5:1 minimum. The accent stays `#0A84FF` elsewhere.
- *(My call)* With `prefers-reduced-transparency`, or where blur is unsupported, panels get a solid fill.
- Shared pieces: button (primary, default, ghost, danger), chip, status and priority chips, panel, table, avatar with initials, progress bar, dialog, empty and error states.

### 5.2 The frame

- A left sidebar replaces the top bar: brand and "Owner · <host>", the **Search** button, the three tabs (Dashboard with the count of pending decisions), **Projects** (each with its task count), **Agents** (each with its current task), and at the foot "Synced N s ago" and Log out. When a refresh fails the foot says so in the warning color.
- The lower sidebar section changes by page, as drawn: on a task page, the epics of its project with their tasks; on Others, "Agents and tokens" and "Settings · Later".
- A breadcrumb and the page's actions top the content; each page opens with its icon, title and one line of summary.
- *(My call)* An agent's dot is green with a task in progress, amber with a task in review and none in progress, grey otherwise. It is derived from the tasks, not from whether a session is connected. A project's color and letter derive from its id and title.

### 5.3 Dashboard

- Subtitle: pending decisions, agents working, today's date.
- Four statistics: In progress (with agent slots in use), Waiting for you, Blocked, Done (with "N approved today").
- "Tasks by status": a proportional bar and its legend.
- **Needs you:** one list for deliveries, cancellations and project proposals, filtered by All / Deliveries / Cancellations / Projects. Each shows kind, id, title, reason, who asked, how long ago, criteria met, and for a project its files. **Approve** acts at once. **Reject** opens a note field, because the domain refuses a rejection without a note.
- **Agents** (queue used against its limit; the orchestrator reads "plans only") and **Blocked** (what each waits for, and that task's status).
- **New task** and **Open board** in the header. *(My call)* New task asks for the project; Open board goes to `/kanban`.

### 5.4 Kanban

- `/kanban` keeps the planned list of projects, in the new style (the mockup has no board for it).
- `/kanban/:projectId`: header with icon, name, area, status, "N tasks · M epics"; tabs **Board**, **Table**, **By agent**; **Filter**, **Sort** and "Updated N s ago".
- **Board:** the seven columns. A card shows id, priority, title, blocked or "Waiting for your approval", labels, assignee, criteria progress. Cancelled is a narrow collapsed strip; open, each card shows who cancelled it and the reason (read from its history). *(My call)* Done shows 10 cards and "N more", which expands.
- Dragging, refusals, **Move anyway**, reasons and stale moves behave as in the 2026-12-02 design; the refusal is the floating bar at the foot, with the gate codes.
- *(My call)* **Table:** id, title, status, priority, assignee, criteria, labels, due date; a column header sorts. **By agent:** one column per agent that carries work in the project, plus Unassigned; it is read-only, since there is no assign control.
- *(My call)* **Filter:** status, priority, assignee, type, label, epic, blocked only. **Sort** (within a column): created (default), priority, due date, title. View, filter and sort live in the URL.
- **New** appears under the Backlog column and in the header (see §6).

### 5.5 Search

**Ctrl K** or the sidebar button opens a palette over tasks (title, id, labels), projects and agents; arrows move, Enter opens, Escape closes. *(My call)* It filters the data already loaded in the browser; no search route, no full-text index.

### 5.6 Task page

- A **full page** at `/kanban/:projectId/tasks/:taskId`, replacing the planned side panel.
- A banner when a request is pending: **Approve** or **Request changes** (a rejection with its note; for a cancellation the buttons read Approve cancellation and Reject).
- Id and type, title, then properties as document rows: status, priority, assignee, epic, labels, dates, **Blocks** and Blocked by. Then description, acceptance criteria with their evidence and "N of M met", the delivery summary when there is one, subtasks, comments with an add box.
- The owner edits title, description, priority, labels and dates in place.
- **History** on the right: each event in words, with `#seq`, short hash and age, and a **Chain verified** badge checked by the server when the page opens. A broken chain shows the first broken `seq` in the danger color.
- *(My call)* The "…" menu holds "Move to…" (every status; the server answers) and "Cancel task" with a confirmation.

### 5.7 Others and login

- **Others:** the two tables as drawn (agents with kind, task types, projects, queue, active tokens; tokens with handle, agent, via, created, last used, state). Register agent, Issue token, the secret shown once with Copy and the `KAIROS_TOKEN` hint, Revoke with a confirmation.
- **Login:** the centered glass card. The lock message counts down.

### 5.8 Backend additions

All owner-only reads or thin routes over existing use cases, with the existing contract, privacy and CSRF tests. No migration, no new domain rule.

| Addition | For |
|---|---|
| `POST /api/tasks/{id}/move` gains `expected_status` (already planned) | stale moves |
| `PATCH /api/tasks/{id}`, `GET` and `POST /api/tasks/{id}/comments` (already planned) | task page |
| `GET /api/tokens`, `POST /api/tokens`, `POST /api/tokens/{id}/revoke` (already planned) | Others |
| `GET /api/epics` | project header, epic property, epic filter, sidebar tree |
| `requested_at` on approvals and proposals, read from their events | "18 min ago" |
| `GET /api/events?type=&since=&limit=` | "N approved today" |
| `hash` on each history event | history list |
| `GET /api/history/verify` → `ok`, `checked`, `broken_at` | Chain verified |

### 5.9 Delivery points

Each is its own PR and ends with a demo URL and screenshots at 1440 px, to compare with the mockup. A point starts when the previous one is merged.

| # | Point | The owner sees |
|---|---|---|
| 2 | **Look and frame** | Tokens, fonts, glass, sidebar, breadcrumbs and shared pieces; login and the three previews restyled. |
| 3 | **Board** | Project list, board, drag, refusal bar, Cancelled, new task, epics in the header. |
| 4 | **Views and search** | Table, By agent, Filter, Sort, Ctrl K. |
| 5 | **Dashboard** | Statistics, status bar, Needs you with filters and decisions, agents, blocked. |
| 6 | **Task page** | The full page, editing, comments, history with hashes and verification. |
| 7 | **Others** | Agents and tokens. |

The optional "recent activity" point of the older design is dropped: the mockup has no such card.

The point 2 plan includes saving the mockup's six source files under `docs/design/`, so whoever builds does not depend on the link. Each point extends `tools/demo/seed.py` with the data its screens need (epics, labels, evidence, comments), so a demo can be compared with the mockup.

**Already built:** point 1 (`main`). The read-only previews of PR #38 and the priority sort of PR #37 are assumed merged before point 2 starts; point 2 restyles those previews, and points 3, 5 and 7 replace them.

### 5.10 Tests

Vitest and Testing Library for the pieces, views, filters, sorting, palette and states; table-driven REST tests for each addition; `pnpm e2e` scenarios per point with screenshots. `python tools/check.py` stays the single check. Visual likeness is judged by the owner on the screenshots; there is no pixel-diff test.

## 6. Where the result will differ from the mockup

These follow from how Kairos works today. Each can be changed, as extra work.

| The mockup shows | Kairos will do | Why |
|---|---|---|
| A task assigned to "You" | Only agents are assignees; otherwise "Unassigned". | The domain assigns to agent profiles only. Making the owner assignable is a domain change. |
| "New" under every column | "New" under Backlog only. | A task the owner creates is born in Backlog; elsewhere it would be a create plus a move that can be refused. |
| Short ids (`BOOT-034`, `KAI-41`) everywhere | An id up to 12 characters is shown whole; a longer one is cut to 8, with the full id on hover and to copy. | Tasks created from the UI get a 32-character id. Readable `KAI-n` numbering needs a stored sequence per project (a migration). |
| "Settings · Later" | Shown disabled. | Nothing to put there yet. |

## 7. What is left to the builder

Component tree, CSS file layout, icon drawing (inline SVG, as in the mockup), the date and "time ago" formatting (en-GB), the palette's matching, and how tables scroll at narrow widths.

## 8. Documents that change with the plan

`docs/ROADMAP.md` (the look and these views move from stage 2 to stage 1), `docs/FEATURES.md` (IDEA-03 search and IDEA-04 Ctrl K partly taken), the slice 5 plan (rewritten from point 2 on), `docs/STATUS.md` and `docs/bootstrap-tasks.md`. The product design's "mythological but simple" look (§10) is replaced by this mockup.

## 9. Amendment: the owner's flat design (2026-12-03, BOOT-041)

After seeing point 2, the owner took all six proposals of the `unslop` design audit and asked to remove the icon above page titles. Where this section and the mockup or §5.1 differ, **this section wins**.

| Topic | Now |
|---|---|
| Surfaces | Plain ground `#0B0C10`, no background glows. No glass: panels, sidebar, dialogs and the login card are solid `#141519` with a 1 px `rgba(255,255,255,.08)` hairline, no blur, no shadow. |
| Brand tile | Flat `#0A84FF`, no gradient and no glow. The same for any later tile that the mockup draws with the gradient. |
| Headings | Page title 36/500 with -0.01em; login title 26/500; card and dialog headings weight 500. |
| Sidebar labels | Sentence case, 12/500, no letter spacing, 8 px below. |
| Color | Only P0 and P1 are colored; P2 and P3 share one neutral grey. Links are `#F5F5F7`, underlined (navigation rows and breadcrumbs are not underlined). |
| Spacing and buttons | Gaps, paddings and margins sit on a 4 px grid (1 and 2 px hairlines aside). Buttons have a 10 px radius instead of a pill. |
| Page header | No icon above the title, on any page. |
| Board cards | A card is `#1F2025` (`#25262B` under the pointer) inside its column, as the mockup steps them; it is not a solid `#141519` panel. |
| Board columns | A column grows with the window, from 244 to 320 px, instead of a fixed 264 px (owner, 2026-12-06). |
| Shadow | One shadow, `--lift`, only under what floats over the board: the dragged card and the refusal bar. Panels and dialogs stay flat (owner, 2026-12-06). |
| Card badges | "Waiting for your approval" is amber (the in-review colors) and "Blocked by" is neutral grey (owner, 2026-12-06). |
| Text greys | The two faintest text greys are one, `--text-dim` (`rgba(235,235,245,.62)`); `--text-faint` is gone (owner, 2026-12-06). |
| Board height | The board fits the window: its sideways scrollbar stays on screen and each column scrolls its own cards, with no scrollbar drawn (owner, 2026-12-04). |

`frontend/src/theme.test.ts` pins these. Board sizes in the mockup stay the guide for layout; a difference of a few pixels that comes from the 4 px grid is expected.

