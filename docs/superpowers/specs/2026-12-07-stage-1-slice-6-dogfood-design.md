# Stage 1, slice 6: dogfood

**Date:** 2026-12-07 · **Status:** proposed, waiting for the owner's approval · **Size:** small

## Intent

Reach the stage 1 milestone: Kairos's own work is tracked in Kairos, by a real Claude Code session that the owner governs from the UI. The point is to find out what hurts when it is used for real.

## Decided by the owner (2026-12-07)

- The board starts with **open work only**. `docs/bootstrap-tasks.md` is not imported: it has no open work left, and importing finished tasks would date their history today and need a gate override on each. The file stays in the repo as history.
- **One worker** carries the tasks: a single profile, `builder`, used by an ordinary Claude Code session.

## Approaches

| Approach | Trade-off | Outcome |
|---|---|---|
| **1. One worker** | Matches native execution, one token, least quota. One task in progress at a time. | **Chosen.** |
| 2. A session per profile | Real separation and parallel work; several terminals and tokens, more quota. | Later, if wanted: only more profiles and tokens. |
| 3. Orchestrator with token-carrying subagents | Closest to a team; local agent files holding tokens, most quota, partly measured (ADR-0008). | Not now. |

## Two gaps to close first

Found by checking each step of the flow against the code:

1. **The owner cannot assign a task.** The domain and `TaskService` allow it, but there is no REST route and no control in the UI; only the orchestrator's MCP tool assigns. Without this, every task would need an orchestrator session.
2. **A new board cannot be set up from the UI.** There is no form to create a project (the route exists), and a profile's projects are chosen at registration from the existing ones and cannot be edited. So the project must exist before any profile is registered.

## What gets built

- **Assign and unassign:** two owner-only routes over the existing use cases (CSRF and privacy tests as every route), and on the task page the "assignee" property becomes a control. A `ready` task with no assignee offers the agents; an assigned `ready` task offers removing it, with a reason. A refusal (scope, queue full) is shown as the board shows refusals. No new domain rule, no migration.
- **New project:** a button and a small form (id, title, area) on the Kanban project list, over `POST /api/projects`.
- **The working loop in `CLAUDE.md`:** how a `builder` session works: `get_context`, `start_task`, branch `<type>/KAI-<n>-<slug>`, evidence per criterion, `submit_for_review`; and `propose_task` with ids `KAI-<n>` for new work.

## Setting up the real board (no code)

1. The owner starts Docker Desktop, runs `docker compose up -d --wait --build` and creates the owner account if there is none.
2. The owner creates the project `kairos`.
3. The owner registers `builder` (agent; `bug`, `feature`, `chore`, `research`; project `kairos`; queue 3) and `orchestrator` (same scope and queue), and issues a token for each.
4. One orchestrator session creates the epics: "Stage 1 follow-ups" and "Stage 2: board and dashboard".
5. A builder session proposes the first tasks (`KAI-1` onwards): the three open task-page design decisions, the deferred review findings worth doing, and the stage 2 items of `docs/ROADMAP.md` that are still missing. The owner accepts or rejects each.

## Done when

One real task has gone the whole way: proposed by the builder, accepted and assigned by the owner, started, delivered with evidence, approved in the UI, with its PR merged and `history` verifying the chain. Friction found on the way is written down in `docs/FEATURES.md`, not fixed inside this slice.

## Non-goals

Importing finished work; editing agent profiles; a form for epics or dependencies; more than one worker; readable ids from a sequence (IDEA-17); backups (IDEA-12).

**Accepted risk:** from now on real data lives only in the `kairos-data` volume, with no backup until IDEA-12.

## Left to the builder

Route shapes, component layout and wording (from the message catalog), and how the delivery is cut into pull requests.
