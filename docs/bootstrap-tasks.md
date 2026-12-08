# Bootstrap tasks

Kairos does not exist yet, so its first tasks live here. They use the same format they will have in Kairos (type, status, criteria) so they can be migrated without rewriting. In stage 1 they are imported into Kairos and this file stays as history. The detail of each task is in the stage 0 plan: [`superpowers/plans/2026-11-26-stage-0-foundations.md`](superpowers/plans/2026-11-26-stage-0-foundations.md).

Statuses: `ready` · `in_progress` · `in_review` · `done`. IDs: `BOOT-nn`.

## BOOT-001 — Project context in the repo
- **Type:** docs · **Status:** `done` · **Branch:** `docs/BOOT-001-project-context` (merged in PR #1)
- **Criteria:**
  - [x] `CLAUDE.md` with map, golden rules and git flow.
  - [x] `docs/` with status, roadmap, ideas, glossary and ADRs.
  - [x] Design spec reviewed by a subagent.
  - [x] The owner merges the PR.

## BOOT-002 — Stage 0 plan
- **Type:** plan · **Status:** `done` · **Branch:** `docs/BOOT-002-stage0-plan` (merged in PR #3) · **Depends on:** BOOT-001
- **Criteria:**
  - [x] Plan in `docs/superpowers/plans/` with small, verifiable tasks (`writing-plans` skill).
  - [x] The owner reviews the plan and chooses the execution method (subagent-driven for the first day, native by default afterwards).

## BOOT-003 — MCP spike: per-agent token
- **Type:** spike · **Status:** `done` · **Branch:** `docs/BOOT-003-mcp-spike-result` (merged in PR #4) · **Plan:** Task 1 · **Depends on:** BOOT-001
- **Criteria:**
  - [x] A minimal MCP server over HTTP requires `Authorization: Bearer` and Claude Code connects from `.mcp.json` on Windows.
  - [x] It is checked whether a subagent can carry its own token or inherits the session's.
  - [x] Result recorded in ADR-0005 (accepted or superseded). The spike code is discarded.
  - [x] The owner merges PR #4.

## BOOT-004 — Tooling and `check`
- **Type:** chore · **Status:** `done` · **Branch:** `chore/BOOT-004-foundations` (PR #6) · **Plan:** Tasks 2–5 · **Depends on:** BOOT-001
- **Criteria:**
  - [x] `uv` installed (with the owner's consent) and `backend/` with a tested health endpoint, Ruff, pyright and pytest.
  - [x] `frontend/` with a PWA skeleton, Biome and Vitest, and UI strings in a message catalog.
  - [x] TypeScript API types generated from OpenAPI, with a drift check that survives Windows line endings.
  - [x] A single `check` command that runs everything and fails if anything fails.

## BOOT-005 — CI, Dependabot and PR template
- **Type:** ci · **Status:** `in_progress` · **Branch:** `ci/BOOT-005-ci` (PR #9 merged; only the ruleset import is left) · **Plan:** Task 9 · **Depends on:** BOOT-004, BOOT-006
- **Criteria:**
  - [x] GitHub Actions workflow with a job named `check` and a Docker smoke job.
  - [x] `dependabot.yml` for `uv`, `npm`, `docker` and `github-actions`, targeting `main`.
  - [x] PR template in English.
  - [ ] The owner imports the `main` ruleset on GitHub (Claude prepares the JSON).

## BOOT-006 — Docker image and compose
- **Type:** build · **Status:** `done` · **Branch:** `build/BOOT-006-docker` (PR #7) · **Plan:** Task 6 · **Depends on:** BOOT-004
- **Criteria:**
  - [x] Multi-stage image, non-root, read-only filesystem, healthcheck.
  - [x] Compose publishes the port only on `127.0.0.1` and keeps data in a named volume, both enforced by tests.
  - [x] A fresh volume is writable by the non-root user; image size and idle RAM recorded.
  - Measured: image **224 MB**, idle RAM **45 MiB** (both under the 300 MB / 200 MiB flags).

## BOOT-007 — Claude Code project configuration
- **Type:** chore · **Status:** `done` · **Branch:** `chore/BOOT-007-claude-config` (PR #8) · **Plan:** Tasks 7–8 · **Depends on:** BOOT-004
- **Criteria:**
  - [x] Hooks that block destructive commands (including `gh pr merge`), remind about `docs/STATUS.md` and format on edit, all unit-tested.
  - [x] Project agents (orchestrator, backend, frontend, bugs, reviewer), path-scoped rules and two skills, with a structural test.

## BOOT-008 — Stage 1 decomposition design
- **Type:** docs · **Status:** `done` · **Branch:** `docs/BOOT-008-stage-1-design` (PR #11) · **Depends on:** BOOT-004..007
- **Criteria:**
  - [x] Stage 1 cut into slices, with the order chosen by the owner (by layers).
  - [x] Technical decisions of slice 1 (pure domain) written down as proposals.
  - [x] The owner approves the design and merges the PR.

## BOOT-009 — Back to Node 24 and ignore Node majors
- **Type:** build · **Status:** `done` · **Branch:** `ci/BOOT-009-dependabot-node` (PR #12) · **Depends on:** BOOT-005
- **Criteria:**
  - [x] Dockerfile back on `node:24-slim`; image builds and answers `/api/health`.
  - [x] Dependabot ignores `node` semver-major updates.
  - [x] The owner merges PR #12.

## BOOT-010 — Stage 1 slice 1 plan (pure domain)
- **Type:** plan · **Status:** `done` · **Branch:** `docs/BOOT-010-slice-1-plan` (PR #13) · **Depends on:** BOOT-008
- **Criteria:**
  - [x] Plan in `docs/superpowers/plans/` with exact interfaces, tests and review focus.
  - [x] The owner reviews the plan and merges the PR.

## BOOT-011 to BOOT-013 — Slice 1: pure domain
- **Type:** feat · **Status:** `done` · **Plan:** Tasks 1–9 of the slice 1 plan · **Depends on:** BOOT-010
- **Criteria:**
  - [x] PR A (#14): vocabulary, dependency graph, progress, gates (BOOT-011).
  - [x] PR B (#15): transition policy and assignment (BOOT-012).
  - [x] PR C (#16, brought into `main` by #17): task changes, approval requests, visibility and property-based invariants (BOOT-013).

## BOOT-014 — Stage 1 slice 2 plan (persistence and history)
- **Type:** plan · **Status:** `done` · **Branch:** `docs/BOOT-014-slice-2-plan` (PR #18) · **Depends on:** BOOT-011 to BOOT-013
- **Criteria:**
  - [x] Plan in `docs/superpowers/plans/` with exact interfaces, tests and review focus.
  - [x] The owner reviews the plan and merges the PR.

## BOOT-015 to BOOT-017 — Slice 2: persistence and history
- **Type:** feat · **Status:** `done` · **Plan:** Tasks 1–9 of the slice 2 plan · **Depends on:** BOOT-014
- **Criteria:**
  - [x] PR A (#19, BOOT-015): subtasks with a kanban status and owner-only registry decisions.
  - [x] PR B (#20, BOOT-016): SQLite schema, migrations, the hash-chained event log and `verify`.
  - [x] PR C (#21, BOOT-017): repositories, `TaskService`, `RegistryService`, queries and database startup.

## BOOT-018 — Project proposals and orchestrator registry rights
- **Type:** feat · **Status:** `done` · **Branch:** `feat/BOOT-018-project-proposals` (PR #22) · **Plan:** [`2026-11-30-project-proposals.md`](superpowers/plans/2026-11-30-project-proposals.md) · **Depends on:** BOOT-017
- **Criteria:**
  - [x] The orchestrator proposes opening a project or changing its status; the owner approves or rejects with a note, like a pull request (ADR-0007).
  - [x] The orchestrator creates epics and registers agent profiles inside its own scope; a subagent of it cannot.
  - [x] Migration `0002`, use cases, and tests (table-driven, a state machine, mutation checks).
  - [x] The owner merges the PR.

## BOOT-019 — Stage 1 slice 3 design (REST and owner login)
- **Type:** design · **Status:** `done` · **Branch:** `docs/BOOT-019-slice-3-design` (PR #23) · **Depends on:** BOOT-018
- **Criteria:**
  - [x] Design in `docs/superpowers/specs/` with approaches, the minimal REST surface, the authentication design and the hand-off to slice 4.
  - [x] The owner reviews the design and merges the PR.

## BOOT-020 — Stage 1 slice 3 plan (REST and owner login)
- **Type:** plan · **Status:** `done` · **Branch:** `docs/BOOT-020-slice-3-plan` (PR #24) · **Depends on:** BOOT-019
- **Criteria:**
  - [x] Plan in `docs/superpowers/plans/` with exact interfaces, tests and review focus, split into PR A (BOOT-021) and PR B (BOOT-022).
  - [x] The owner reviews the plan and merges the PR.

## BOOT-021 — Stage 1 slice 3, PR A: owner login
- **Type:** feat · **Status:** `done` · **Branch:** `feat/BOOT-021-owner-login` (PR #25) · **Depends on:** BOOT-020
- **Criteria:**
  - [x] Migration `0003`, pure authentication rules, argon2id, sessions with hashed ids, attempt limiting and the local `owner` command.
  - [x] A default-deny guard on `/api` with CSRF and `Origin` checks, and a test that fails if any route escapes it.
  - [x] An independent review with every Important finding fixed test-first, and the owner merges the PR.

## BOOT-022 — Stage 1 slice 3, PR B: the minimal REST surface
- **Type:** feat · **Status:** `done` · **Branch:** `feat/BOOT-022-rest-api` (PR #26) · **Depends on:** BOOT-021
- **Criteria:**
  - [x] The rejection-to-HTTP table (exhaustive over `RejectionCode`) and edge validation (blank ids, NUL bytes, lone surrogates, unknown fields).
  - [x] Registry read queries by actor, and the routes for tasks, approvals, projects, epics, agents and proposals, all acting as the owner.
  - [x] Generated API types, `check: OK`, and a Docker run through the real API.
  - [x] An independent review with every Important finding fixed test-first, and the owner merges the PR.

## BOOT-024 — Stage 1 slice 4 design (MCP, agents and tokens)
- **Type:** design · **Status:** `done` · **Branch:** `docs/BOOT-024-slice-4-design` (PR #28) · **Depends on:** BOOT-022
- **Criteria:**
  - [x] Design in `docs/superpowers/specs/` with approaches, the token and identity model, the tools, the harness and the three-PR delivery, read by a fresh builder first.
  - [x] The owner reviews the design and merges the PR.

## BOOT-025 — Stage 1 slice 4 plan (MCP, agents and tokens)
- **Type:** plan · **Status:** `done` · **Branch:** `docs/BOOT-025-slice-4-plan` (PR #29) · **Depends on:** BOOT-024
- **Criteria:**
  - [x] Plan in `docs/superpowers/plans/` with exact interfaces, tests and review focus, split into PR A (BOOT-026 tokens and identity), PR B (BOOT-027 `/mcp` and agent tools) and PR C (BOOT-028 spike, orchestrator tools and harness).
  - [x] The owner reviews the plan and merges the PR.

## BOOT-026 — Stage 1 slice 4, PR A: tokens and identity
- **Type:** feat · **Status:** `done` · **Branch:** `feat/BOOT-026-agent-tokens` (PR #30, merged) · **Depends on:** BOOT-025
- **Criteria:**
  - [x] A subagent of the orchestrator is an agent for every write (`effective_kind`), with a hand-written table test and a structural test.
  - [x] Token rules in `domain/tokens.py`, migration `0004`, `TokenService` (hash only, revoke effective on the next request, one active token per agent and subagent) and the local `agents token` command.
  - [x] An independent review with every Important finding fixed test-first, and the owner merges the PR.

## BOOT-027 — Stage 1 slice 4, PR B: `/mcp` and the agent tools
- **Type:** feat · **Status:** `done` · **Branch:** `feat/BOOT-027-mcp-agent-tools` (PR #31, merged) · **Depends on:** BOOT-026
- **Criteria:**
  - [x] The authenticated `/mcp` endpoint (bearer token on every request, `Origin` check, `503` on a busy database, `no-store`), refusals as readable tool errors, and the 13 agent tools; identity from the token only, tested with a real MCP client.
  - [x] Size limits on text and lists at the edge, `.mcp.json` and the connect recipe, `check: OK`, a Docker run and a real Claude Code call to `get_context`.
  - [x] An independent review with every Important finding fixed test-first, and the owner merges the PR.

## BOOT-028 — Stage 1 slice 4, PR C: the spike, the orchestrator tools and the harness
- **Type:** feat · **Status:** `done` · **Branch:** `feat/BOOT-028-orchestrator-harness` (PR #32, merged) · **Depends on:** BOOT-027
- **Criteria:**
  - [x] The spike measured on the installed build (4 `claude -p` runs) and ADR-0008 records what is a boundary and what is a mitigation; the recorded hook payloads are fixtures.
  - [x] The 13 `orchestrator_*` tools (4 reads, 9 writes), refused by the domain to an orchestrator token with `via` and to every agent, never shown to them, and no tool to approve, cancel, delete or resolve.
  - [x] The `guard_orchestrator.py` hook, wired and unit-tested over the recorded payloads, and agent definitions with explicit allowlists, checked by a structural test and tied to the server's tool list.
  - [x] `check: OK`, a Docker run with a real MCP client, and an independent review with every Important finding fixed.
  - [x] The owner merges the PR.

## BOOT-029 — Stage 1 slice 5 design (the owner's UI)
- **Type:** docs · **Status:** `done` · **Branch:** `docs/BOOT-029-slice-5-design` (PR #34, merged) · **Depends on:** BOOT-028
- **Criteria:**
  - [x] Design in `docs/superpowers/specs/` with the three tabs (Dashboard, Kanban, Others), the delivery points, the backend additions and the owner's calls.
  - [x] The owner reviews the design and merges the PR.

## BOOT-030 — Stage 1 slice 5 plan (the owner's UI)
- **Type:** plan · **Status:** `done` · **Branch:** `docs/BOOT-030-slice-5-plan` (PR #35, merged) · **Depends on:** BOOT-029
- **Criteria:**
  - [x] Plan in `docs/superpowers/plans/` with exact interfaces, tests and review focus, split into five points: BOOT-031 shell and login, BOOT-032 Kanban, BOOT-033 Dashboard, BOOT-034 task panel, BOOT-035 Others (point 6, activity, only if asked).
  - [x] The owner reviews the plan and merges the PR.

## BOOT-031 — Slice 5 point 1: the shell and login
- **Type:** feat · **Status:** `done` · **Branch:** `feat/BOOT-031-ui-shell-login` (PR #36, merged) · **Depends on:** BOOT-030
- **Criteria:**
  - [x] Dark theme tokens, message catalog, routes and the three-tab frame (Dashboard, Kanban, Others) with tests.
  - [x] API layer (CSRF on writes, `Problem` to `ApiProblem`, `401` handling) and the session, with nothing in browser storage.
  - [x] Login page (wrong password, locked account), guarded routes, logout.
  - [x] `tools/demo/seed.py` and `pnpm e2e` with screenshots; `python tools/check.py` passes.
  - [x] Independent review (Review Focus 3 and 5): the Important findings and most Minor ones fixed test-first; the rest recorded in `docs/STATUS.md`. The demo runs on port 8001, off the real container.
  - [x] The owner looks at the demo and merges the PR.

## BOOT-037 — Slice 5 point 1b: a read-only preview of the data
- **Type:** feat · **Status:** `done` · **Branch:** `feat/BOOT-037-data-preview` (PR #38, merged) · **Depends on:** BOOT-031
- **Criteria:**
  - [x] The data hooks (`useProjects`, `useTasks`, `useAgents`, `useApprovals`, `useProposals`, polled every 5 s while visible) with tests.
  - [x] Dashboard, Kanban and Others show the server's data read-only, with loading, error, empty and "could not refresh" states; every string in the catalog.
  - [x] Typed board fixtures for the UI tests; the seed's delivery is made by the agent; an e2e `preview` scenario with screenshots; `python tools/check.py` passes.
  - [x] The owner looks at the demo and merges the PR.

## BOOT-036 — Sort the task list by priority
- **Type:** feat · **Status:** `done` · **Branch:** `feat/BOOT-036-task-priority-sort` (PR #37, merged) · **Depends on:** —
- **Criteria:**
  - [x] `GET /api/tasks?sort=priority` puts P0 first and keeps creation order on ties; `sort=created` is the default; another value is `422`; the MCP tools keep the default.
  - [x] A REST test (red before, green after); `schema.d.ts` regenerated; `python tools/check.py` passes.
  - [x] The owner merges the PR.

## BOOT-038 — Slice 5 on the new mockup: design and plan
- **Type:** docs · **Status:** `done` · **Branch:** `docs/BOOT-038-ui-redesign-design` · **Depends on:** BOOT-037
- **Criteria:**
  - [x] Design that amends the 2026-12-02 one and plan for points 2 to 7, approved by the owner.
  - [x] `ROADMAP`, `FEATURES` and the old plan point to them.
  - [x] The owner merges the PR.

## BOOT-039 — Slice 5 point 2: look and frame
- **Type:** feat · **Status:** `done` · **Branch:** `feat/BOOT-039-ui-look-frame` · **Depends on:** BOOT-038
- **Criteria:**
  - [x] Plan Tasks 1 to 5, test-first; `python tools/check.py` and `pnpm e2e` pass.
  - [x] The design audit (`unslop`) and then the code review, with their findings handled.
  - [x] The owner looks at the demo and merges the PR.

## BOOT-041 — The owner's flat design
- **Type:** feat · **Status:** `done` · **Branch:** `feat/BOOT-041-ui-flat-design` · **Depends on:** BOOT-039
- **Criteria:**
  - [x] The six `unslop` proposals and no icon above page titles (spec §9), test-first.
  - [x] The owner looks at the demo and merges the PR.

## BOOT-032 — Slice 5 point 3: the board
- **Type:** feat · **Status:** `done` · **Branch:** `feat/BOOT-032-ui-board` · **Depends on:** BOOT-041
- **Criteria:**
  - [x] Plan Tasks 6 to 10, test-first; `python tools/check.py` and `pnpm e2e` pass.
  - [x] The design audit (`unslop`) and then the code review, with their findings handled.
  - [x] The owner looks at the demo and merges the PR.

## BOOT-042 — The SVG icon
- **Type:** feat · **Status:** `done` · **Branch:** `feat/BOOT-042-svg-icon` · **Depends on:** nothing
- **Criteria:**
  - [x] `python tools/check.py` passes (PR #51).
  - [x] The owner merges the PR.

## BOOT-043 — The five minor Dependabot updates
- **Type:** build · **Status:** `done` · **Branch:** `build/BOOT-043-dependencies` · **Depends on:** nothing
- **Criteria:**
  - [x] `python tools/check.py` passes (PR #49).
  - [x] The owner merges the PR.

## BOOT-044 — Python 3.15
- **Type:** build · **Status:** `done` · **Branch:** `build/BOOT-044-python-315` · **Depends on:** nothing
- **Criteria:**
  - [x] `python tools/check.py` passes on 3.15; the image starts on data seeded by 3.13 (PR #50).
  - [x] The owner merges the PR.

## BOOT-045 — Design the richer Dashboard
- **Type:** docs · **Status:** `done` · **Branch:** `docs/BOOT-045-dashboard-design` · **Depends on:** BOOT-032
- **Criteria:**
  - [x] The owner approves the amendment.
  - [x] The plan's point 5 is rewritten to match.
  - [x] The owner merges the PR.

## BOOT-040 — Slice 5 point 4: views and search
- **Type:** feat · **Status:** `in_review` · **Branch:** `feat/BOOT-040-ui-views-search` · **Depends on:** BOOT-032
- **Criteria:**
  - [x] Plan Tasks 11 to 13, test-first; `python tools/check.py` and `pnpm e2e` pass.
  - [x] The design audit (`unslop`) and then the code review, with their findings handled.
  - [ ] The owner looks at the demo and merges the PR.

## BOOT-033 — Slice 5 point 5a: the Dashboard, reading
- **Type:** feat · **Status:** `in_review` · **Branch:** `feat/BOOT-033-ui-dashboard` · **Depends on:** BOOT-040
- **Criteria:**
  - [x] Plan Tasks 14 to 15d, test-first; `python tools/check.py` and `pnpm e2e` pass.
  - [x] The design audit (`unslop`) and then the code review, with their findings handled.
  - [ ] The owner looks at the demo and merges the PR.

## BOOT-046 — Slice 5 point 5b: the Dashboard, deciding
- **Type:** feat · **Status:** `in_review` · **Branch:** `feat/BOOT-046-ui-decisions` · **Depends on:** BOOT-033
- **Criteria:**
  - [x] Plan Tasks 16 to 16c, test-first; `python tools/check.py` and `pnpm e2e` pass.
  - [x] The design audit (`unslop`) and then the code review, with their findings handled.
  - [ ] The owner looks at the demo and merges the PR.

## BOOT-034 — Slice 5 point 6: the task page
- **Type:** feat · **Status:** `done` · **Branch:** `feat/BOOT-034-ui-task-page` (PR #56, merged) · **Depends on:** BOOT-046
- **Criteria:**
  - [x] Plan Tasks 17 to 19; `python tools/check.py` and `pnpm e2e` pass.
  - [x] The design audit (`unslop`) and then the code review, with their findings handled.
  - [ ] The owner looks at the demo and merges the PR.

## BOOT-035 — Slice 5 point 7: Others
- **Type:** feat · **Status:** `done` · **Branch:** `feat/BOOT-035-ui-others` (PR #57, merged) · **Depends on:** BOOT-034
- **Criteria:**
  - [x] Plan Tasks 20 to 22, test-first; `python tools/check.py` and `pnpm e2e` pass.
  - [x] The design audit (`unslop`) and then the code review, with their findings handled.
  - [x] The owner looks at the demo and merges the PR.

## BOOT-047 — The owner's four board design changes
- **Type:** feat · **Status:** `in_review` · **Branch:** `feat/BOOT-047-board-design` · **Depends on:** BOOT-035
- **Criteria:**
  - [x] Columns that grow with the window (244 to 320 px); one shadow under the dragged card and the refusal bar; "Waiting for your approval" amber and "Blocked by" neutral grey; the two faintest text greys merged.
  - [x] Spec §9 amended and `theme.test.ts` pins each change; `python tools/check.py` and `pnpm e2e` pass.
  - [ ] The owner looks at the demo and merges the PR.

## BOOT-048 — Slice 6 design and plan (dogfood)
- **Type:** docs · **Status:** `done` · **Branch:** `docs/BOOT-048-slice-6-design` · **Depends on:** BOOT-047
- **Criteria:**
  - [x] Design in `docs/superpowers/specs/`, approved by the owner.
  - [x] Plan in `docs/superpowers/plans/`, split into BOOT-049 to BOOT-052.
  - [x] The owner reviews the plan and merges the PR.

## BOOT-049 — The owner assigns tasks
- **Type:** feat · **Status:** `done` · **Branch:** `feat/BOOT-049-owner-assigns` · **Depends on:** BOOT-048
- **Criteria:**
  - [x] Plan Tasks 1 and 2, test-first; `python tools/check.py` and `pnpm e2e` pass.
  - [x] Design check on the screenshots and the code review, with their findings handled.
  - [x] The owner looks at it and merges the PR.

## BOOT-050 — Access requests
- **Type:** feat · **Status:** `done` · **Branch:** `feat/BOOT-050-access-requests` · **Depends on:** BOOT-049
- **Criteria:**
  - [x] Plan Tasks 3 to 6, test-first; `python tools/check.py` passes; ADR-0009.
  - [x] An independent review with its findings handled.
  - [x] The owner merges the PR.

## BOOT-051 — Deciding and joining
- **Type:** feat · **Status:** `done` · **Branch:** `feat/BOOT-051-decide-and-join` · **Depends on:** BOOT-050
- **Criteria:**
  - [x] Plan Tasks 7 and 8, test-first; `python tools/check.py` and `pnpm e2e` pass.
  - [x] A design audit and an independent review with their findings handled.
  - [x] The owner merges the PR.

## BOOT-054 — Keep sessions away from other agents' access
- **Type:** chore · **Status:** `done` · **Branch:** `chore/BOOT-054-secret-guard` · **Depends on:** BOOT-051
- **Criteria:**
  - [x] The design approved by the owner; the guard built test-first; `python tools/check.py` passes; ADR-0010.
  - [x] An independent review with its findings handled.
  - [x] The owner merges the PR.

## BOOT-052 — The plan file and the loop
- **Type:** docs · **Status:** `done` · **Branch:** `docs/BOOT-052-plan-and-loop` · **Depends on:** BOOT-051
- **Criteria:**
  - [x] Plan Task 9; `python tools/check.py` passes.
  - [x] The owner merges the PR.

## BOOT-056 — The secrets guard refuses acts, not mentions
- **Type:** fix · **Status:** `in_review` · **Branch:** `fix/BOOT-056-guard-mentions` · **Depends on:** BOOT-054
- **Criteria:**
  - [x] Test-first; `python tools/check.py` passes; ADR-0011.
  - [ ] The owner merges the PR.
