# Stage 1, slice 6: dogfood

**Date:** 2026-12-07 · **Status:** approved by the owner (2026-12-07) · **Size:** project

## Intent

Reach the stage 1 milestone: Kairos's own work is tracked in Kairos by real Claude Code sessions that the owner governs. The owner wants to ask an agent in the terminal to join Kairos, and to say yes or no in the app; and to plan work in a file that feeds the board.

## Decided by the owner (2026-12-07)

- A **project is opened only by an agent's proposal**, approved by the owner (ADR-0007). No "new project" form in the UI.
- **Permissions are approved by the owner in the app.**
- An agent asked in the terminal **requests its own profile**; the request appears in the app.
- Each project has a **`PLAN.md`** at its root: the file brings new tasks in, the board runs them (approach A below).
- **One worker**, `builder`, carries the tasks. An orchestrator coordinates when asked.
- `docs/bootstrap-tasks.md` is not imported (no open work left in it); it stays as history.

## Goals, non-goals, anti-goals

- **Goal:** from an empty board to one real task done, with the owner copying no secret and typing no API call.
- **Non-goals:** more than one worker; per-subagent tokens; editing a profile by hand in the UI; forms for projects, epics or dependencies; wiring repositories other than Kairos; readable ids from a sequence (IDEA-17); backups (IDEA-12); anything that runs Claude by itself.
- **Anti-goals:** a file edit that moves or closes a task; a request that grants anything before the owner approves it; a secret shown in a session transcript.

## Approaches

**Who carries the work.** One worker (**chosen**: one token, least quota) · a session per profile (parallel, more to manage; later, only more profiles) · orchestrator with token-carrying subagents (most quota, partly measured, ADR-0008).

**`PLAN.md` and the board.**

| Approach | Trade-off | Outcome |
|---|---|---|
| **A. The file brings tasks in, the board runs them** | The owner can plan in text; the statuses in the file are a snapshot that lags. | **Chosen.** |
| B. The file is generated from the board | Simplest; no planning in the file. | Rejected. |
| C. Two-way sync | A text edit could close a task and skip the owner's approval. | Rejected. |

**How an agent gets in** (my call). **The session generates its secret and sends only the hash** with the request; approval activates it. Rejected: the server returning the secret to a polling client (the secret crosses the wire twice and an unidentified caller must be answered with it), and the current path alone, where the owner copies a token (kept, as a fallback).

## 1. Access requests

A request asks for a profile or for more permissions. The owner decides it in the Dashboard's "Needs you".

- **New agent (no token yet).** A repo command generates a secret, stores it in a file outside the repo, and sends agent id, kind (`agent` or `orchestrator`), task types, projects (may be empty) and the secret's hash. It prints a short code derived from the hash, never the secret. The card shows the same code.
- **Existing agent.** An MCP tool, with its token, asks for more projects or task types.
- **Approval** creates the profile and its token, or widens the profile, in one transaction, with events. **Rejection** needs a note and grants nothing. The owner approves what is shown or rejects it.
- **The unidentified door** is one new route on the `/api` allow-list. It only creates a pending request. It refuses a request carrying a browser `Origin`, an id that already exists or is reserved (`owner`, `system`), and more than 5 pending requests; a pending request expires after 1 hour (my numbers).
- **Rules live in `domain/`**; needs a migration and an ADR (it changes how identity is issued, ADR-0005).

**Where the secret lives** (changed while planning, flagged to the owner with the plan). The orchestrator and the `builder` share one repo folder, so any secret picked up automatically from the project would make one overwrite the other. Each agent's secret goes to its own file under the owner's home folder (`~/.kairos/`), and the owner starts a session with `python tools/kairos_agent.py start <id>`, which sets `KAIROS_TOKEN` and runs `claude`. This is the fallback the design foresaw; no spike is needed, because passing the variable from the parent process is already verified (ADR-0005).

## 2. A new project reaches its proposer

Today an approved project is not in anyone's permissions, so the orchestrator that proposed it cannot create its epics. Approving an "open project" proposal now also adds the project to the proposer's profile; the card says so.

## 3. The owner assigns

The domain and `TaskService` allow it, but there is no REST route or control. Add owner-only assign and unassign routes, and make the assignee on the task page a control: a `ready` task with no assignee offers the agents; an assigned `ready` task offers removing it, with a reason. Refusals show as on the board. No new domain rule.

## 4. `PLAN.md`

At the repo root. One entry per task:

```markdown
## KAI-3 · Show the open blockers from the server
- type: feature · priority: P2 · status: proposed

Why and what, in a few lines.

- [ ] A verifiable criterion.
```

- A skill, run by the `builder`, does both directions. **In:** an entry without a `KAI-<n>` id is proposed with `propose_task` under the next free number, and the id is written back. **Out:** the status of each entry is rewritten from Kairos.
- After an entry is imported, **the board is the truth**: edits to its text, status or checkboxes change nothing in Kairos.
- An agent sees what it carries and what it proposed, so a task the owner creates in the UI enters the file once it is assigned to the `builder`. The skill never removes an entry.
- The file changes through a pull request like any other, so it lags; the app is where to look.
- No parser in the product: the format is for the skill.

## 5. The working loop

`CLAUDE.md` says how a `builder` session works: `get_context`, `start_task`, branch `<type>/KAI-<n>-<slug>`, evidence per criterion, `submit_for_review`. The orchestrator acts only when the owner writes to it.

## The first day, which is also the acceptance test

1. The owner starts the container and creates the account if there is none.
2. A session asks to join as `orchestrator`; the owner approves.
3. The orchestrator proposes the project `kairos`; the owner approves, and it gains the project. It creates the epics "Stage 1 follow-ups" and "Stage 2: board and dashboard".
4. A session asks to join as `builder` (`bug`, `feature`, `chore`, `research`; project `kairos`; queue 3); the owner approves.
5. The `builder` writes `PLAN.md` with the open work (the three task-page design decisions, deferred findings worth doing, missing stage 2 items) and imports it. The owner accepts or rejects each.
6. One task goes all the way: assigned, started, delivered with evidence, approved, its PR merged, `history` verifying the chain.

Friction found on the way goes to `docs/FEATURES.md`, not into this slice.

## Constraints

The golden rules of `CLAUDE.md`; loopback only; TDD; one pull request per piece; the owner merges.

**Accepted risk:** real data lives only in the `kairos-data` volume, with no backup until IDEA-12.

## Left to the builder

Route and tool names, tables, component layout and wording, how the code is shown, the order of the pull requests.
