# Stage 1, Slice 5: the richer Dashboard

**Date:** 2026-12-04 · **Status:** approved by the owner (2026-12-04) · **Size:** a small change to an approved design · **Task:** BOOT-045 · **Amends:** [`2026-12-03-stage-1-slice-5-ui-redesign-design.md`](2026-12-03-stage-1-slice-5-ui-redesign-design.md) §5.2, §5.3, §5.8, §5.9 and §6 · **Mock:** [`dashboard.html`](../../design/2026-12-04-dashboard/dashboard.html) and [`agents.html`](../../design/2026-12-04-dashboard/agents.html) (static, demo data)

Where this document and the amended one differ, this one wins. The flat design (§9 there) still applies.

## 1. Intent and why

The planned Dashboard shows too little to decide from. The owner asked for a much richer one, reviewed the proposal and chose **scope A**: fix what the proposal does badly (repetition, undrawn states, page length, keyboard use and contrast), bring "Recent activity" back, show how long work has sat in its status, and keep one status bar.

**Goals:** the first screen answers "what do I decide, what is stuck, how the work is spread"; the owner can tell whether the data is trustworthy.

**Non-goals:** the global filter and the other extras (§7); a mobile layout or anything under 1024 px; new domain rules or migrations.

**Anti-goals:** the same task shouting from three cards; a card that looks clickable and goes nowhere; an age or a figure the server cannot back.

## 2. Approaches

How to deliver point 5, which this makes about twice as large:

| Approach | Trade-off | |
|---|---|---|
| **A. Two PRs:** 5a reads (figures, the Agents tab, side cards, activity, epics, status bar, their states), then 5b decisions (Needs you, proposed tasks, confirmations, action failures) | Two review rounds instead of one; each PR is reviewable and the owner steers after 5a. | **Proposed** |
| B. One PR | One round of reviews; a very large diff, and nothing to look at until all of it is done. | |
| C. Fixes after the planned point 5 | Ships sooner; the same cards are built and then rebuilt. | |

## 3. The page

At 1440 px, top to bottom:

1. Header: title, **Open board**, **New task**. No summary line under the title (owner).
2. Four statistics in one row, also at 1024 px: Waiting for you, Blocked, In progress, Done.
3. Two columns. Left: **Needs you**, **Tasks by status** (one thin bar with its legend, over all projects), **Proposed tasks**. Right: **Urgent**, **Blocked**, **Not with an agent yet**.
4. Two columns: **Recent activity**, **Epics**.

**Agents has a tab of its own** (owner): the sidebar tabs become Dashboard, Kanban, **Agents**, Others. The page `/agents` holds the agents table. *(My call)* Agent profiles' tokens stay in Others, as planned for point 7; the sidebar's list of agents stays.

| Block | Content | Empty | Limit |
|---|---|---|---|
| Needs you | Deliveries, cancellations and project proposals; filter All / Deliveries / Cancellations / Projects. Kind, priority, id, title, quoted reason or summary, who, how long ago, criteria met, one piece of evidence or the files, "Holds up <ids>". Ordered by tasks held up, then priority, then oldest request. | "Nothing here. Agents are working." Under a filter: "No <kind> waiting." | five, then "N more" |
| Proposed tasks | Tasks in `proposed`: **Accept to backlog**, **Discard** (confirms). Not counted in "Waiting for you" or the badge. | "No proposed tasks." | three |
| Agents (its own tab) | Working on, in progress for, slots meter with "<used> of <limit>", in review. The orchestrator reads "plans only". | "No agents registered." | all |
| Urgent | Open P0 and P1; then overdue or due within 7 days. | "No open P0 or P1." / "No open task is due within 7 days." | five each |
| Blocked | Grouped by blocker, with the tasks that wait for it. | "Nothing is blocked." | three blockers, four tasks each |
| Not with an agent yet | No acceptance criteria; `ready` with no assignee. | "None." | three each |
| Tasks by status | "<n> tasks · <p> active projects". | "0 tasks" | |
| Recent activity | Events by agents and the orchestrator, and gates the owner overrode. | "No agent activity in the last 100 events." | five |
| Epics | Done of non-cancelled, as counts. | "No epics." | five unfinished |

## 4. The review's fixes

| # | Fix | Behavior |
|---|---|---|
| 1 | States | Each block loads, fails and recovers on its own: a placeholder while loading; "Could not load" with **Retry** when there is nothing to show. When a refresh fails, the old data stays, a line under the header says since when it is stale, and the sidebar foot turns to the warning color. A failed decision shows its message inside the item, which stays, and refetches. |
| 2 | Cancellations | The button reads **Approve cancellation** and asks for confirmation, naming the task and what it holds up. **Approve** of a delivery or a project still acts at once. **Reject** opens the note field, required by the domain. |
| 3 | Repetition | A task that is in Needs you carries a "Needs you" chip in Urgent and Blocked, which moves the focus to its item; its second line there drops what the item already says. It is marked, not hidden, so counts stay true. |
| 4 | Statistics | Waiting for you (count by kind, "oldest <age>"), Blocked ("<id> holds up <n>", the largest) jump to their block; In progress (slot meter) opens the Agents tab. Done has no target and does not look clickable. |
| 5 | Keyboard and contrast | One visible focus ring on every control; hover on every clickable row; empty slots at 3:1 or better against the panel; an agent's state in the sidebar also in words (accessible name and tooltip). |
| 6 | Length | Four statistics in a row from 1024 px, a thinner status bar, Agents on its own tab. |

## 4b. Expanding a request (owner)

Each item of Needs you has a down-arrow button, **Show everything**, that opens it in place; several can be open at once, and **Approve** and **Reject** stay under the content. While open, the short quote and evidence preview are hidden, since the full text replaces them. The button is a real button with its expanded state, usable from the keyboard.

| Request | Shows, in full |
|---|---|
| Delivery | Delivery summary; every acceptance criterion with all its evidence (kind, author, content); description; subtasks with their status; working notes. |
| Cancellation | The reason; what changes if approved (the tasks that stop waiting, with titles); description; criteria and evidence; working notes. |
| Project | What would be done (open, or the new status), title, area, the whole summary and every file. |

A section with nothing reads "None.". Agent text is shown as text: nothing in it is a link or markup. All of it is data the server already gives; no backend change.

**Not included: the code changes.** Kairos stores no diff and reads nothing from GitHub, so a pull request shows only as what the agent wrote or attached. Linking a task to its pull request is IDEA-07.

## 5. Time in the current status

`TaskResponse` gains `status_since: datetime | None`: the time of the task's latest `status_changed` event, else of its `item_created` event. The owner's task reads (the list and one task) fill it; every other answer, MCP's included, leaves it `None`. Derived on read: no migration, no domain rule.

Shown as "In progress for" in Agents, and on a cancellation item as "in progress for <duration>" (with the status it is in). A delivery already shows its age from `requested_at`. No value, no text. Nothing is colored or flagged as stalled: that needs a threshold, which is IDEA-06.

## 6. Backend and contract

Besides `requested_at` and `GET /api/events` (planned, Task 14) and `GET /api/epics` (done in point 3), only `status_since`. Recent activity reads `GET /api/events?limit=100` and filters in the browser: display only. Owner-only, with the existing privacy and contract tests; the TypeScript types are regenerated.

Counts come from the loaded lists. "approved today" comes from events and reads "200+" at the cap; if events fail, only that note and Recent activity are missing.

## 7. Left for later

Recorded in `docs/FEATURES.md`: global filter by project, epic or agent; each agent's next queued task; shortcuts and commands; "since your last visit" and a count in the tab title; batch triage; the full dependency chain; throughput and cycle time (needs an aggregate route). Assign buttons and quota use stay out.

## 8. Tests

Test-first as in the plan: every figure and text with fixed data and a fixed clock; each empty, loading, failed and stale state; the confirmation (nothing sent when dismissed, once when confirmed); `status_since` after create, after a move and after a second move. `pnpm e2e` approves a delivery, rejects a cancellation with a note and approves a project. Each PR closes as the plan says (design audit, then review) with screenshots at 1440 and 1024 px.

## 9. What is left to the builder

Component tree, CSS layout, the placeholder's look, the exact duration format.

## 10. Documents that change with the plan

The slice 5 plan (point 5 rewritten as 5a and 5b), `docs/bootstrap-tasks.md`, `docs/STATUS.md`.
