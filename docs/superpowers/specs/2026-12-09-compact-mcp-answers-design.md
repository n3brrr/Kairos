# Compact MCP answers

**Date:** 2026-12-09 · **Status:** approved by the owner; built in BOOT-074 ([plan](../plans/2026-12-22-compact-mcp-answers.md), which lists three corrections) · **Size:** small change (one slice of backend work, no schema or REST change)

## Intent

Every Claude Code session that works on Kairos pays for the answers of the MCP tools with the owner's Claude Pro quota (golden rule 5). Today those answers are far bigger than the agent needs, and the cost grows as a task is worked:

- Every write tool that returns a task (`start_task`, `release_task`, `comment_task`, `update_task`, `attach_evidence`, `submit_for_review`, `request_cancellation`, `propose_task`, `add_subtask`, `move_subtask` and the orchestrator's assign, unassign, triage and dependency tools) answers with the whole `TaskResponse`: description, every criterion with **all its evidence**, subtasks, notes. A piece of evidence may be up to 50,000 characters (`LongText`), so each new `attach_evidence` or `comment_task` sends everything attached before it again. The cost of a task grows roughly with the square of its evidence.
- `get_context`, `list_my_tasks` and `orchestrator_list_tasks` return every task in full, with no paging.

The owner chose **receipts and summaries** (option 1 of the brainstorm): writes answer with a short receipt, lists with a short summary per task, and `get_task` stays the one place that returns everything.

## Goals, non-goals, anti-goals

**Goals**
- The size of a write answer does not depend on how much evidence, how many comments or how long a description the task has.
- A list answer costs a fixed amount per task, whatever the task holds.
- An agent can still do its whole loop (`get_context` → `get_task` → work → `submit_for_review`) with no extra step except one `get_task` to read the task it starts.

**Non-goals**
- No change to the REST API, the OpenAPI document, the generated TypeScript types or the UI: the owner's reads keep `TaskResponse` (so no contract drift).
- No paging, no new filters, no `detail` parameter (option 2, rejected: the default would stay expensive).
- No truncation of stored evidence (option 3, rejected): what is stored does not change, only what a tool echoes.
- No change to refusals: a refused call is still a tool error holding the `Problem` JSON.

**Anti-goals**
- An answer so short that an agent has to call `get_task` after every write to know what happened. A receipt must carry the new status and, when a gate fails, the gate list (which already travels as the error).
- Any permission living in the shape of an answer. Which task an actor may see is still decided by the use case (golden rule 1).

## Approaches

1. **Receipts and summaries (chosen by the owner).** New small models only for `/mcp`. Saves on both the write and the list side, and does not depend on an agent remembering to ask for less.
2. A `detail` parameter on each tool. Keeps today's models, but the default stays expensive.
3. Truncating each piece of evidence to about 500 characters when echoed. The smallest change, but it does not stop a write from repeating the whole task.

## Design

Two new response models, in `backend/src/kairos/features/mcp/summaries.py` (not in `tasks/api.py`, which feeds the OpenAPI document):

```
TaskReceipt  { id, title, status, assignee }
TaskSummary  { id, title, type, project_id, parent_id, status, priority, assignee,
               blocked_by, due_date,
               criteria_total, criteria_with_evidence,
               subtasks_total, subtasks_open }
```

Both are built from the domain `Task`, as `task_response` is. `subtasks_open` counts the subtasks that are not `done`.

| Tool | Answers with (today → new) |
|---|---|
| `get_context` | `tasks: TaskResponse[]` → `TaskSummary[]`; the rest (`identity`, `profile`, `in_progress`) unchanged |
| `list_my_tasks`, `orchestrator_list_tasks` | `TaskResponse[]` → `TaskSummary[]` |
| `get_task` | `TaskResponse` (unchanged: the one full read) |
| `start_task` | `TaskResponse` (**unchanged**, the owner's call: the agent needs the criteria at this moment) |
| `release_task`, `comment_task`, `update_task`, `attach_evidence`, `submit_for_review`, `request_cancellation`, `propose_task`, `add_subtask`, `move_subtask` | `TaskResponse` → `TaskReceipt` |
| `orchestrator_assign_task`, `unassign_task`, `triage_task`, `add_dependency`, `remove_dependency` | `TaskResponse` → `TaskReceipt` |
| every other tool (`request_access`, `orchestrator_create_epic`, `register_agent`, the proposals and lists of agents, projects and proposals) | unchanged: they are small and carry no evidence |

`submit_for_review` already writes the summary and then moves the task; a refusal still ends the call with the failed gates as the error, so its receipt only ever shows `in_review`.

**First thing to measure, before the change.** The SDK builds each answer twice, as text content and as `structured_content` (`mcp/server/mcpserver/utilities/func_metadata.py`). The text copy certainly reaches the model; whether the structured copy is also counted is not verified. The first task of the plan measures the byte size of a real `attach_evidence` and a `get_context` answer, text and structured, and records both numbers in the plan. If the structured copy is counted, a cheap way to drop it (or the text copy) goes into `docs/FEATURES.md` as a separate decision: this slice does not change the SDK's behavior.

**Tests** (`backend/tests/mcp_server`):
- The existing tests that read `structured_content` of a write or a list are updated to the new shapes; `get_task` and `start_task` tests are untouched.
- A size test: a task with 1 vs 10 pieces of evidence (each 5,000 characters) gives the **same** receipt size for `comment_task` and `attach_evidence`, and a summary of the same size in a list.
- `criteria_with_evidence` and `subtasks_open` are checked on a task with a mix of states.
- An agent still gets `not_found` for a task it may not see, through every tool, as today.

## What the docs say

- `CLAUDE.md` keeps the list of tools (their names do not change) and gets one sentence: lists and writes answer in short; `get_task` is the full read.
- `.claude/agents/orchestrator.md` and the `sync-plan` skill name the tools by name only; they are read again for any sentence that depends on a full answer (`sync-plan` already calls `get_task` for the status, so it is unaffected).
- `docs/STATUS.md` and the plan are updated when the block closes.

## Left to the builder

- Exact field order and names inside the two models, as long as the table above holds.
- Where the `Task` → summary mapping lives (a function next to the models is enough).
- Whether `TaskSummary.due_date` should be dropped if no agent flow uses it: keep it only if a test or a skill reads it.
- The content of the plan's first measuring task (a throwaway script is fine; it is not committed).

## Risks

- An agent prompt or skill that relied on a full answer after a write. The two that name the tools were checked (above); a new one must read what the write answers, or call `get_task`.
- The summary hides a task's evidence from `orchestrator_list_tasks`: that is the point, and `get_task` shows it when needed.
