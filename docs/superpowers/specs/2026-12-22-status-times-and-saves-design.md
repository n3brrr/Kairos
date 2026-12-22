# Status times and task saves cost what changed

**Date:** 2026-12-22 · **Status:** approved by the owner on 2026-12-22 · **Size:** small change (one pull request, backend only, no change of what any route or tool returns)

## Intent

Two costs grow with use, not with what is asked:

- `latest_times` (`features/history/log.py`) reads **every** event of a type for the given tasks and keeps the last one in Python. The board asks for it on every poll.
- `TaskRepository.save` deletes and inserts again **all** the criteria, evidence, dependencies and subtasks of a task on every write. Moving a task that holds ten pieces of evidence of 50,000 characters rewrites half a megabyte.

## Design

**`latest_times`: one row per task.** The database picks the newest event of each id with one index seek per id (built this way instead of the approved `max(seq)` with `GROUP BY`, which would still walk every index entry of the task). With `payload_key`, the filter moves into the query (`json_type(payload, '$.status') IS NOT NULL`). The result is the same dictionary.

**`save`: the caller says what the task was.** `save(task, before)` receives the task the use case loaded in the same write transaction (`None` when it creates one). The service already has it, so there is no new read. For each part of the task:

| Part | When it is equal to `before` | When it changed |
|---|---|---|
| the `items` row | written as today (one small upsert) | the same |
| dependencies, subtasks | nothing | replaced, as today |
| a criterion | nothing | its row is inserted, updated or deleted |
| the evidence of a criterion | nothing | that criterion's evidence is replaced; if the old list is the start of the new one, only the new pieces are inserted |

Domain values are frozen dataclasses, so "equal" is `==`.

**Index.** `evidence` has no index on its task, so every read scans the table. A migration adds one on `(task_id, criterion_id, position)`, and another on `events (type, entity_id, seq)`, which `latest_times` needs. Adding an index does not touch the rows of `events` (golden rule 3).

## Refused

- **`save` reads the stored task and compares.** Safe against a caller that passes the wrong `before`, but it reads all the evidence again to avoid writing it.
- **A "dirty" flag on the domain task.** It puts a storage concern in the pure domain.
- **A `status_since` column on `items`.** The fastest read, but the same fact would live in two places and could disagree with the history.

## Risk

A wrong `before` would leave stale rows. The write lock is held from the load to the save, so nothing changes in between; and a property test saves random pairs (`before`, `after`) and checks that what is read back is exactly `after`.

## Tests

- 1,000 status events for one task: the query returns one row, and the dates are the same as before for every use of `latest_times`.
- A move of a task with evidence runs no statement on `evidence`; an added, edited and removed piece is saved exactly.
- The property test above.
- The migration runs on a database with data, and `python -m kairos.features.history` still prints `OK`.

## What the owner approved

The design, with the one thing that reaches the real database: the migration that adds two indexes to the real database. It is reversible and changes no data.
