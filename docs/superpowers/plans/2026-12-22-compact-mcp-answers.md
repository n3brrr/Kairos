# Compact MCP answers: plan

**Spec:** [`2026-12-09-compact-mcp-answers-design.md`](../specs/2026-12-09-compact-mcp-answers-design.md) · **Task:** BOOT-074 · **Mode:** native

One pull request, backend only. REST, OpenAPI and the UI do not change.

## Tasks

- [x] **1. Measure before the change.** A throwaway script (not committed) sizes the answers of a task with 10 pieces of evidence of 5,000 characters. Results below.
- [x] **2. Tests first** (`backend/tests/mcp_server/test_compact_answers.py`): the same size with 1 or many pieces of evidence for `comment_task`, `attach_evidence`, `get_context`, `list_my_tasks` and `orchestrator_list_tasks`; the receipt; the counts of a summary; `get_task` and `start_task` still full. The existing tests that read a full answer after a write now read the task.
- [x] **3. `features/mcp/summaries.py`**: `TaskReceipt`, `TaskSummary` and their mappings; the tools of the spec's table use them.
- [x] **4. Prompts and docs:** `sync-plan` (see below), `CLAUDE.md`, the spec's status.
- [x] **5. `python tools/check.py`.**

## Measured

| Answer (characters) | Text before | Structured before | Text after | Structured after |
|---|---|---|---|---|
| `attach_evidence` | 51,498 | 50,936 | 85 | 75 |
| `get_context` (one task) | 52,106 | 51,150 | 638 | 472 |

Each answer is built twice, as text and as `structured_content`. Whether the structured copy also reaches the model is still not verified; this change shrinks both.

## Decided while building

- `subtasks_open` counts the steps that still block a review (`SUBTASK_OPEN` in the domain: `todo` and `in_progress`), not every step that is "not `done`" as the spec says. An agent cannot move a step past `in_review`, so the spec's count would never reach zero for it.
- `due_date` is not in the summary: no agent flow or skill reads it, which is the spec's own condition for keeping it.
- The spec says `sync-plan` is unaffected. It is not: its step 3 copied the description and the criteria from `list_my_tasks`. It now calls `get_task` for each task it adds.
