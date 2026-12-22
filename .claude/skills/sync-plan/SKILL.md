---
name: sync-plan
description: Bring new PLAN.md entries into Kairos and copy each task's status back into the file. Use in a builder session when the owner asks to sync the plan, import tasks from PLAN.md or refresh its statuses.
---

# Sync the plan

Needs the `mcp__kairos__*` tools. If they are missing, stop and tell the owner to start the session with `python tools/kairos_agent.py start builder`.

An **entry** is a `##` heading outside a code block, with what follows it. A heading `## <id> · <title>` is already in Kairos; a heading with no ` · ` is new.

## 1. New entries, one at a time

1. Take the next number: the highest `KAI-<n>` in the file plus one.
2. Call `propose_task` with `id` `KAI-<n>`, `project_id` `kairos`, the heading as `title`, `type` and `priority` from the entry, its prose as `description`, its checkboxes as `criteria` (`c1`, `c2`, …) and, if it has `epic:`, that id as `parent_id`.
3. **Write the id and `status: proposed` into the file at once**, before the next entry.
4. If it answers `already_exists`, call `get_task` for that id. The same title means an earlier run proposed it and did not write it down: write the id and its status. Otherwise try the next number.
5. Any other refusal: leave the entry as it is and report the message. Do not change the entry to make it pass.

## 2. Statuses

For each entry with an id, call `get_task` and rewrite **only** its `status:` with the task's status. `not_found` leaves the entry as it is.

## 3. Tasks that are not in the file yet

Call `list_my_tasks`. Add an entry at the end for each open task whose id no heading has (the owner created it in the app). The list only holds summaries, so call `get_task` for each one you add: `## <its id> · <title>`, its type, priority and status, its description and one checkbox per criterion.

## Never

Remove or reorder entries, tick a checkbox, or change anything in Kairos beyond proposing new entries. The file is committed with the work, through a pull request.

Finish by saying what was proposed, what changed status and what was refused. The owner accepts or rejects each proposal in the app.
