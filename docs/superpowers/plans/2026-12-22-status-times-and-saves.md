# Status times and task saves cost what changed: plan

**Spec:** [`2026-12-22-status-times-and-saves-design.md`](../specs/2026-12-22-status-times-and-saves-design.md) · **Task:** BOOT-075 · **Mode:** native

One pull request, backend only. It is built on BOOT-071 (the same repository file). No route or tool returns anything different.

- [x] **1. Tests first.** `tests/history/test_log.py`: 1,000 events of one task give one row, and the dates match the newest event, with and without `payload_key`. `tests/tasks/test_write_cost.py`: a move writes nothing to `evidence`, `criteria`, `dependencies` or the subtasks; attaching inserts one row; a property test saves random pairs (`before`, `after`) and reads back `after`. `tests/db/test_migrations.py`: migration 0006 keeps the rows and the history chain, and can be undone.
- [x] **2. `latest_times`** asks for the newest event of each id with one index seek per id.
- [x] **3. `TaskRepository.save(task, before)`** writes only what differs. With no `before` it replaces everything, as today.
- [x] **4. `TaskService`** passes the task it loaded in the same transaction.
- [x] **5. Migration 0006** adds the two indexes.
- [x] **6. Docs** (`PLAN.md`, `RISKS.md`, `HISTORY.md`, `STATUS.md`) and `python tools/check.py`.

## Decided while building

- `latest_times` looks each id up with its own index seek instead of `max(seq)` with `GROUP BY`: grouping still walks every index entry of the task, so it would grow with the history.
