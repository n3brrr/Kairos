# Improvement ideas and review passes

This file holds what **could** be added to Kairos. Nothing here is built without the owner's approval.

## How a pass works

A *pass* is a short, periodic round (for example at the end of each stage) to propose improvements.

1. Read `STATUS.md`, the current spec and what already exists in the product.
2. Look at the running product, not only the code: what friction is there when using it with agents?
3. Add new ideas to the table with the next `IDEA-nn` ID, value, cost and suggested stage. Do not duplicate: search first.
4. Record the pass in the log below.
5. The owner decides per idea: **accepted** (becomes a Kairos task), **postponed** or **discarded** (with a short reason). Ideas are never deleted.

Value and cost scale: `L` (low), `M` (medium), `H` (high).

## Ideas

| ID | Idea | Value | Cost | Suggested stage | Status |
|---|---|---|---|---|---|
| IDEA-01 | Task templates per type, with pre-filled acceptance criteria | H | L | 1 | proposed |
| IDEA-02 | "Today / This week" view to focus among the ~200 active tasks | H | M | 2 | proposed |
| IDEA-03 | Global search and saved filters (SQLite FTS5) | H | M | 2 | partly accepted: search over the loaded data and filters in the URL are in slice 5; full-text and saved filters stay proposed |
| IDEA-04 | Command palette (`Ctrl+K`) and keyboard shortcuts on the board | M | L | 2 | partly accepted: the `Ctrl+K` search palette is in slice 5; commands and other shortcuts stay proposed |
| IDEA-05 | Keyboard-driven batch approval ("quick review mode") | H | L | 2 | proposed |
| IDEA-06 | Stalled-task detection (in progress with no events for N days) | H | L | 2 | proposed |
| IDEA-07 | Task ↔ GitHub branch/PR link through the `KAI-n` ID | M | M | 2 | proposed |
| IDEA-08 | Desktop notifications when approvals are pending | M | L | 3 | proposed |
| IDEA-09 | Estimated Claude Pro quota use per agent and task | M | M | 3 | proposed |
| IDEA-10 | Per-agent quality metrics: review rejection rate, time to approval | M | L | 2 | proposed |
| IDEA-11 | Recurring personal routines (weekly review, upkeep) as automation templates | M | L | 3 | proposed |
| IDEA-12 | Scheduled backup to JSON/Markdown with verified restore | H | M | 4 | proposed |
| IDEA-13 | Per-agent policies: edit limits, time-in-progress limits, allowed types editable from the UI | M | M | 3 | proposed |
| IDEA-14 | Link to the agent session transcript or summary from each task in review | M | M | 3 | proposed |
| IDEA-15 | Custom fields per task type (dynamic schema and type editor) | M | H | 3+ | postponed: fixed fields in stage 1 |
| IDEA-16 | Own identity per subagent (token with permissions bounded by the parent agent's) | M | M | after the spike | proposed, depends on ADR-0005 |
| IDEA-17 | Readable task ids (`KAI-n`) from a stored sequence per project (needs a migration) | M | M | 2 | proposed |
| IDEA-18 | The owner as an assignee (a domain change) | M | M | 2 | proposed |
| IDEA-19 | Dashboard filter by project, epic or agent | H | M | 2 | postponed: after the slice 5 Dashboard |
| IDEA-20 | Expandable review in "Needs you": every criterion and its evidence without opening the task | H | M | 2 | accepted: in the slice 5 Dashboard |
| IDEA-21 | Each agent's next queued task, next to its current one | M | L | 2 | postponed: after the slice 5 Dashboard |
| IDEA-22 | "Since your last visit" in recent activity, and the pending count in the tab title | M | M | 2 | postponed: after the slice 5 Dashboard |
| IDEA-23 | Batch triage of proposed tasks | M | M | 2 | postponed: after the slice 5 Dashboard |
| IDEA-24 | The full dependency chain of a blocked task | M | M | 2 | postponed: after the slice 5 Dashboard |
| IDEA-25 | Throughput, cycle time and cumulative flow (needs an aggregate route) | M | H | 3 | postponed: the event read caps at 200 |
| IDEA-26 | Run agent sessions in WSL2 or a container, with no access to the owner's home folder or to Docker (a real boundary; ADR-0010) | H | M | 4 | proposed: needs a spike first |
| IDEA-27 | Read a task like a pull request: *What changed / Why / How it was tested* first, in a few short lines, and everything else (description, evidence, history) folded below. The same in "Needs you" and on the task page, so a delivery is reviewed in a moment | H | M | 2 | accepted: [design](superpowers/specs/2026-12-23-read-like-a-pr-design.md) approved 2026-12-23, not started |
| IDEA-28 | Click anywhere on a card to open its task, not only on the title. Dragging, copying the id and the keyboard keep working | H | L | 2 | accepted: [design](superpowers/specs/2026-12-23-read-like-a-pr-design.md) approved 2026-12-23, not started |

## Pass log

| Date | Who | What was added |
|---|---|---|
| 2026-11-26 | Claude | Initial pass: IDEA-01 to IDEA-14, from the brainstorming requirements. |
| 2026-11-26 | Claude | IDEA-15 and IDEA-16, from the answers about custom fields and subagents. |
| 2026-12-03 | Claude | IDEA-17 and IDEA-18, from the differences between the owner's mockup and the product. |
| 2026-12-04 | Owner and Claude | IDEA-19 to IDEA-25, the extras of the Dashboard review left out of slice 5. Its shortcuts proposal is already IDEA-04 and IDEA-05. |
| 2026-12-08 | Owner and Claude | IDEA-26, left out when the owner chose guards for the agents' secrets. |
| 2026-12-23 | Owner and Claude | IDEA-27 and IDEA-28, what got in the owner's way on the first day on the real board (KAI-7). |
