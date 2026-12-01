# Kairos status

> **Read this first.** If context was lost, this file says where we are. Rewrite it (do not append) when closing each block of work.

**Last updated:** 2026-11-30 · **Phase:** stage 1. Slices 1 and 2 are in `main`; project proposals (BOOT-018, PR #22) are merged too; the slice 3 design (BOOT-019, PR #23) is merged and its plan (BOOT-020) is in review.

## Where we are

- **Stage 0 is done in `main`:** backend and frontend skeletons, contract pipeline (OpenAPI → TypeScript, drift-checked), the single `check` command, Docker image and compose (224 MB, 45 MiB idle RAM), Claude Code project config (hooks, five agents, three path-scoped rules, two skills), and CI (`check` and `docker` jobs, Dependabot, PR template). PRs #1 to #9 are merged. The owner confirmed the project hooks load (`/hooks`). The `/agents` wizard no longer exists in Claude Code 2.1.332: agents are just the files in `.claude/agents/`.
- **Stage 1 is cut into six slices** (design: [`superpowers/specs/2026-11-26-stage-1-decomposition-design.md`](superpowers/specs/2026-11-26-stage-1-decomposition-design.md)). The owner chose "by layers": 1 pure domain, 2 persistence and history, 3 REST and owner login, 4 MCP, agents and tokens, 5 minimal UI, 6 dogfood. Each slice gets its own plan and PRs.
- The stage 1 design (PR #11) and the slice 1 plan (PR #13) are merged, and so is the Node 24 fix (PR #12): `main` is green and the `main` ruleset is imported (squash only, `check` required).
- **Slice 1 (the pure domain) is in `main`** (PRs #14, #15 and #16 reached it through the recovery PR #17; plan: [`superpowers/plans/2026-11-26-stage-1-slice-1-domain.md`](superpowers/plans/2026-11-26-stage-1-slice-1-domain.md)): vocabulary, dependency graph and progress, gates, the transition policy as one data table, assignment and the queue, task changes, evidence, comments, dependencies, approval requests, visibility and property-based invariants. `backend/src/kairos/domain/` is pure (a test enforces stdlib-only imports).
- **How strong the tests are:** the policy test walks every (status, status, actor kind) triple against a hand-written copy of design §6.3. A stateful Hypothesis model plays the use cases and checks the invariants after every step. I mutation-checked them: nine deliberate rule breaks (an agent approving, the busy-agent rule overridable, backward moves keeping the assignment, the review gate ignoring evidence, evidence smuggled through the criteria field, retyping an assigned task, submitting another agent's task, and others) each fail the suite. The first version of the model never reached `IN_PROGRESS`; that was found and fixed.
- **Independent review of the whole slice** found 1 Critical and 6 Important issues, all fixed test-first except one that needs the owner (see below). The Critical one: evidence could be written through the `criteria` field, bypassing the evidence gate.
- **Decisions beyond the plan** (ledger R1 to R13; the ones that change the spec are now written in §6.4 and §6.5): the one-in-progress rule per agent is an invariant nobody can override, the owner included; the queue limit is checked at assignment only; evidence only enters through `decide_attach_evidence`; a task's type cannot change while it is assigned; `created_by` grants visibility only while a task is unassigned.
- **Slice 2 (persistence and history) is in `main`** (PRs #19, #20 and #21; [plan](superpowers/plans/2026-11-26-stage-1-slice-2-persistence.md)): subtasks with a kanban status; SQLite in WAL with an Alembic baseline, partial unique indexes and triggers; the hash-chained event log and `python -m kairos.features.history` to verify it; repositories, `TaskService` (13 use cases, each one transaction), `RegistryService`, visibility-filtered `TaskQueries`, and the app migrating its database on startup. Measured in Docker at that time: 80 MiB idle RAM, a 249 MB image, `verify` answers `OK`.
- **Owner ruling of 2026-11-30 (ADR-0007):** the slice 2 plan said projects, epics and agents were owner-only; that was the builder's call. Now the orchestrator session (never a subagent) **proposes** opening a project or changing a project's status (any status), and the owner approves or rejects it with a summary and the files involved, like a pull request. The orchestrator creates epics and registers `agent` profiles only inside its own scope (its projects, task types and queue length); a status proposal is limited to a project it holds. Nobody but the owner deletes a project.
- **BOOT-018 is in `main`** (PR #22, [plan](superpowers/plans/2026-11-30-project-proposals.md)): domain decisions in `domain/proposals.py` and `domain/registry.py`, migration `0002` (`project_proposals`), `RegistryService` use cases. `python tools/check.py` printed `check: OK` on the final code (910 backend tests). An independent review (opus) found 0 Critical and 2 Important issues (a flaky state-machine test and an overclaim about `via`), both fixed.
- **Slice 3 design is in `main`** (BOOT-019, PR #23): [`superpowers/specs/2026-11-30-stage-1-slice-3-rest-owner-login-design.md`](superpowers/specs/2026-11-30-stage-1-slice-3-rest-owner-login-design.md). The owner chose the **minimum REST surface** and to test step by step. It also records the three-layer harness that keeps a subagent from acting as the orchestrator (a hook, subagent definitions, and a per-subagent token checked by the server), handed to slice 4.
- **Slice 3 plan (BOOT-020, branch `docs/BOOT-020-slice-3-plan`, worktree `Kairos-wt/BOOT-020`) is in review:** [`superpowers/plans/2026-11-30-stage-1-slice-3-rest-owner-login.md`](superpowers/plans/2026-11-30-stage-1-slice-3-rest-owner-login.md): PR A (BOOT-021, the owner can log in: migration `0003`, pure auth rules, `AuthService`, the local command, a default-deny guard) then PR B (BOOT-022, the minimal REST surface, the rejection-to-HTTP table, generated types).
- **Verified in Docker (2026-11-30):** `docker compose up -d --build --wait` from the worktree, then `docker compose exec kairos python -m kairos.features.history` printed `OK: 0 events verified`, the database was at revision `0002` with the `project_proposals` table, `/api/health` answered `ok`, the image was 249 MB and idle RAM about 62 MiB. **`docker compose up -d --wait` alone does not rebuild an existing `kairos:dev`: use `--build` after the code changes.**
- Nothing is running. Leftover scratch volumes (empty, or a database with 0 events) from my verifications: `boot-006_kairos-data`, `boot-009_kairos-data`, `boot-017_kairos-data` and `boot-018_kairos-data`. The project hook `guard_bash.py` blocks `docker volume rm` on purpose, so the owner removes them: `docker volume rm boot-006_kairos-data boot-009_kairos-data boot-017_kairos-data boot-018_kairos-data` (type it with `!` in the prompt). Never `docker compose down -v` on the real one.

## What the spike decided (ADR-0005)

- Per-agent token works: `Authorization: Bearer ${KAIROS_TOKEN}` from `.mcp.json` is sent on Windows (Claude Code 2.1.332).
- Subagents share the session identity by default (attributed with `via`).
- A subagent can carry its own token only as an opt-in, verified through `--agents` only. The agent-file route (`.claude/agents/*.md` in a trusted folder) is **unverified**; it is part of slice 4. Its step "run `/agents`" is obsolete: check the agent through the `@agent-` autocomplete instead.

## Next (in order)

1. The owner reads and merges the slice 3 plan PR (**Squash and merge**), or asks for changes.
2. Execute PR A (BOOT-021) natively, then its independent review and PR; after the owner merges it, PR B (BOOT-022).
3. Slices 4 to 6, one plan each, in order. Slice 4 starts with a spike on subagent identity (design §7).

## Waiting on the owner

- Merge the slice 3 plan PR (**Squash and merge**).
- Remove the four scratch Docker volumes listed above (the project hook blocks `docker volume rm`, on purpose): in PowerShell, `docker volume rm boot-006_kairos-data boot-009_kairos-data boot-017_kairos-data boot-018_kairos-data`.
- **Decide how agents finish tasks that have subtasks** if the slice 2 rule is not what you want: subtasks are items with ids, and the carrier moves them among `todo`, `in_progress` and `in_review`; only the owner approves.

## How to resume ("continúa por donde lo dejaste")

Default execution mode is **native**: Claude does the tasks itself with `superpowers:executing-plans`, then one independent reviewer checks the whole branch. Subagent-driven only if the owner asks.

1. Read this file, then `CLAUDE.md`, then the stage 1 design and the current slice's plan in `docs/superpowers/plans/`.
2. Run `gh pr list` to see what the owner merged. Start every task from `origin/main` in its own worktree (`git worktree add ../Kairos-wt/<ID> -b <branch> origin/main`). Push with `git push -u origin <branch>`.
3. Rulings still in force: **pnpm only** for JavaScript/TypeScript, **uv** for Python (prefix `C:\Users\nebur\AppData\Local\Microsoft\WinGet\Links` on PATH when `uv` is not found); dev dependency `httpx2`, not `httpx`; TypeScript stays on 5.x (`openapi-typescript` crashes on 7); use Git Bash for `curl`; the project hooks block `npm`, force-push, `git add .` and `gh pr merge`.
4. The stage 0 ledger (git-ignored scratch) is at `D:\FuckEstudios\Idiomas\Kairos-wt\stage0\.superpowers\sdd\2026-11-26-stage-0-foundations\progress.md`; it holds the deferred minor findings.
5. Update this file when the next block is done.

## Open risks

- **"Never a subagent" is advisory until slice 4.** Subagents share the session token and `via` is a label the caller declares (ADR-0005), so a subagent that omits `via` looks like the orchestrator. The proposal, epic and registration rules are enforced in the domain but only bind an honest caller until `via` comes from a per-subagent token. Slice 4 must build the actor, including `via`, from the token and cross-check `Actor.kind` with the stored profile kind.
- **Agent-file subagent token** (see above): unverified. Until verified, subagents are the same agent with `via` attribution.
- **Two languages:** the backend/frontend contract depends on generating types from OpenAPI (ADR-0001); drift is checked in `check` and CI.
- **Claude Pro quota:** subagent-driven runs and the spike spend it; native is the default for that reason.
- **Deferred minor findings from BOOT-018:** `ProjectProposal.via` and its column are always empty; `decide_propose_open_project` ignores `project.status`; a pending proposal goes stale if the owner acts on the project directly (reject it with a note); `pending_project_proposals` takes the write lock for a read; `update_proposal` has no `state = 'pending'` guard; the one-pending invariant in the state machine cannot fail before the unique index raises; `compare_metadata` ignores CHECK constraints and partial-index WHERE clauses.
- **Deferred minor findings from slice 2** (ledger): the engine URL breaks on a `%` in the data folder name; subtask row ids `<task>:<subtask>` can collide when ids contain `:`; blank task and subtask ids are accepted; "insertion order" relies on `rowid`; `UnitOfWork` leaks a connection if `BEGIN IMMEDIATE` times out and the lifespan does not dispose the engine if the migration fails; `verify` prints a traceback when `kairos.db` has no `events` table; a lone surrogate in a comment raises instead of being rejected (the Pydantic edges should refuse it); an agent can probe ids through `ALREADY_EXISTS` (server-generated ids fix it); every transaction, reads included, takes the write lock; agent profiles may use the ids `owner` or `system`.
- **Slice 3 and 4 must remember** (domain findings, also in the ledger): an orchestrator profile can be assigned a task it can never start; field values are not validated by the domain (priority, labels, dates): Pydantic does that at the edges; `Task.project_id` cannot change; `fields_updated` records field names, not values.
- **Deferred minor findings from stage 0** (ledger): `check.py` crashes with a traceback if `uv` or `pnpm` is missing; the SPA catch-all is GET-only; `/docs`, `/redoc` and `/openapi.json` are public until auth lands (slice 3); pyright does not cover `tools/`.
