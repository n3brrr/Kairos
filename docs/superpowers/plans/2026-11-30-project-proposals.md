# Project Proposals Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (native is the owner's default) to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** An orchestrator session proposes opening a project or changing a project's status; the owner reads a summary and the files involved and approves or rejects, like a pull request. The orchestrator also creates epics directly and registers agent profiles, but only inside its own scope (owner ruling of 2026-11-30, after the plan was first approved).

**Architecture:** Same shape as task approval requests (design §6.6): pure `decide_*` functions in a new `domain/proposals.py`, a `project_proposals` table (migration `0002`, never edit `0001`), repository methods and `RegistryService` use cases that write state and events in one transaction. A proposal changes nothing until the owner approves it. Nothing in this slice deletes a project.

**Tech Stack:** Python 3.13, SQLAlchemy 2 Core, Alembic, pytest, Hypothesis (as in slice 2).

**Spec:** [`../specs/2026-11-26-kairos-design.md`](../specs/2026-11-26-kairos-design.md) §2, §6.1, §6.6 (amended in Task 1). Owner rulings of 2026-11-30: (1) a proposed project does not exist until the owner approves; (2) the orchestrator creates epics directly; (3) the proposal lists informational file paths, Kairos never reads the repository; (4) the owner registers agent profiles, and so does an orchestrator session (not a subagent) within its own scope: only `AGENT` profiles, with `allowed_project_ids` and `allowed_task_types` each a subset of the orchestrator's own profile, and never over an existing id. `ORCHESTRATOR` profiles stay owner-only, and nobody can grant more than they hold.

## Global Constraints

- Who may propose: `actor.kind is ORCHESTRATOR and actor.via is None`. A subagent (`via` set), an agent and the system never propose. The owner acts directly (never proposes).
- Registering a profile: the owner freely; a plain orchestrator (`via is None`) only if its own stored profile has `kind ORCHESTRATOR`, the new profile has `kind AGENT`, and its projects and task types are subsets of the orchestrator's (`OUT_OF_SCOPE` otherwise; no stored profile for the actor is `NOT_PERMITTED`). Replacing an existing profile stays `ALREADY_EXISTS` (the service already refuses it); changing one later is owner-only and not built yet. Tokens arrive in slice 4, which must decide who may issue them.
- Only the owner resolves a proposal and changes a project's status directly. Rejecting needs a note (`REASON_REQUIRED`), as in `decide_resolve_request`.
- Any target status is allowed (`active`, `queued`, `paused`, `archived`) except the current one.
- One pending proposal per project id (`DUPLICATE_REQUEST`), enforced in the domain and by a partial unique index.
- Events are append-only (golden rule 3): three new `EventType`s, `PROJECT_PROPOSED`, `PROJECT_PROPOSAL_RESOLVED`, `PROJECT_STATUS_CHANGED`.
- English everywhere; `check` must pass; no `git add .`; commits end with the `Co-Authored-By` line.

## Review Focus

1. A subagent of the orchestrator (`via` set) proposing a project or creating an epic: rejected, nothing written.
2. The orchestrator approving, rejecting or resolving its own proposal, or changing a status directly: `NOT_PERMITTED`, tables and event count untouched (parametrized over every `RegistryService` method and every non-owner actor).
3. A proposal to open an id that exists, or that became a project after the proposal was made: rejected at proposal time and again at approval; a failed approval leaves the proposal pending.
4. Blank summary, blank file entries, blank title or area: `EMPTY_TEXT`.
5. Two pending proposals for one project: the second is `DUPLICATE_REQUEST`; resolving one allows a new one.
6. Privilege escalation through profiles: an orchestrator registering an `ORCHESTRATOR` profile, an agent with a project or task type the orchestrator lacks, or an agent over an existing id (including its own): rejected, nothing written. A subagent of the orchestrator registering anything: `NOT_PERMITTED`.

---

## File Structure

- Create `backend/src/kairos/domain/proposals.py`: `ProjectProposal`, `ProposalKind`, `ProposalState`, the four decisions.
- Modify `backend/src/kairos/domain/registry.py` (epic rule), `domain/events.py` (three event types).
- Create `backend/src/kairos/adapters/db/migrations/versions/0002_project_proposals.py`; modify `adapters/db/schema.py`.
- Modify `backend/src/kairos/features/registry/repository.py` and `service.py`.
- Tests: `tests/domain/test_proposals.py`, `tests/domain/test_registry.py` (epic rule), `tests/db/test_migrations.py`, `tests/test_app_database.py` (head `0002`), `tests/tasks/test_proposals_service.py` and `tests/tasks/test_proposals_properties.py` (they reuse the `env` fixture there; basenames unique across `tests/`).
- Docs: spec, slice 2 plan "My calls", `docs/GLOSSARY.md`, `.claude/agents/orchestrator.md`, `docs/adr/0007-orchestrator-proposes-projects.md`, `docs/STATUS.md`, `docs/ROADMAP.md` if it names this.

---

### Task 1: Docs and ADR

**Files:** the docs listed above.

- [ ] **Step 1: Amend the spec.** §2 (orchestrator "does not approve, may propose projects, creates epics and registers agents within its own scope"), §6.1 Project bullet (lifecycle changes arrive by owner action or approved proposal), §6.6 (a paragraph: project proposals, summary plus files, pending until the owner decides, no deletion by anyone but the owner).
- [ ] **Step 2: Correct the slice 2 plan.** In "My calls" (line 28) and the `registry.py` bullet (line 84), append `(Amended by BOOT-018: the orchestrator also creates epics and proposes projects; see the project proposals plan.)`. Do not rewrite the original text.
- [ ] **Step 3: ADR-0007** with the `new-adr` skill: context (the slice 2 "owner only" call was the builder's, not the owner's), decision (the four owner rulings above), consequences (a new table, a new request family beside task requests).
- [ ] **Step 4: Glossary and agent file.** Add "Project proposal | Propuesta de proyecto" to `docs/GLOSSARY.md`; add to `.claude/agents/orchestrator.md`: may propose a new project or a status change with a summary and files, creates epics, never approves.
- [ ] **Step 5: Run** `uv run --project backend pytest tools/tests -q` (the structural test covers `.claude/`). Expected: pass. **Commit** `docs: let the orchestrator propose projects (BOOT-018)`.

### Task 2: Domain decisions

**Files:** create `domain/proposals.py`, `tests/domain/test_proposals.py`; modify `domain/events.py`, `domain/registry.py`, `tests/domain/test_registry.py`.

**Interfaces — Produces:**
- `ProposalKind(StrEnum)`: `OPEN_PROJECT = "open_project"`, `CHANGE_STATUS = "change_status"`. `ProposalState(StrEnum)`: `PENDING`, `APPROVED`, `REJECTED` (values lowercase).
- `ProjectProposal` frozen dataclass: `project_id: str`, `kind: ProposalKind`, `requested_by: str`, `summary: str`, `files: tuple[str, ...]`, `title: str | None = None`, `area: str | None = None`, `target_status: ProjectStatus | None = None`, `state: ProposalState = PENDING`, `note: str | None = None`, `via: str | None = None`, `id: int | None = None`. `OPEN_PROJECT` carries `title` and `area`; `CHANGE_STATUS` carries `target_status`.
- `Proposed(proposal: ProjectProposal, events: tuple[Event, ...])`; `Resolved(proposal: ProjectProposal, project: Project | None, events: tuple[Event, ...])` (`project` is the project to save: new or with the new status); `ProposalDecision = Proposed | Resolved | Rejected` split by function as below.
- `decide_propose_open_project(actor: Actor, project: Project, summary: str, files: tuple[str, ...], id_taken: bool, pending: bool) -> Proposed | Rejected`
- `decide_propose_project_status(actor: Actor, project: Project | None, project_id: str, target: ProjectStatus, summary: str, files: tuple[str, ...], pending: bool) -> Proposed | Rejected` (`project is None` is `NOT_FOUND`; `target == project.status` is `WRONG_STATUS`)
- `decide_resolve_project_proposal(actor: Actor, proposal: ProjectProposal, approve: bool, note: str | None, project: Project | None, id_taken: bool) -> Resolved | Rejected`
- `decide_change_project_status(actor: Actor, project: Project | None, target: ProjectStatus) -> Created[Project] | Rejected` (owner only; the `Created` type is in `registry.py`)
- `decide_create_epic` accepts the owner and an orchestrator with `via is None`.
- `decide_register_agent(actor: Actor, profile: AgentProfile, registrar: AgentProfile | None = None)` in `registry.py`: `registrar` is the actor's own stored profile (the service loads it; the owner passes none). Owner as before; a plain orchestrator needs `registrar` of kind `ORCHESTRATOR`, `profile.kind is AGENT`, `profile.allowed_project_ids <= registrar.allowed_project_ids` and `profile.allowed_task_types <= registrar.allowed_task_types`, else `OUT_OF_SCOPE` (a wrong kind is `FIELD_NOT_ALLOWED`); the event payload gains `registered_by_scope: true` for an orchestrator.

- [ ] **Step 1: Write the failing tests** `test_proposals.py`, table-driven over actor (owner, orchestrator, orchestrator with `via="sub"`, agent, system) × decision: only the plain orchestrator proposes (`Proposed`, one `PROJECT_PROPOSED` event with `kind`, `summary`, `files` in the payload); only the owner resolves and changes status; the rest `NOT_PERMITTED`. Also: blank summary or a blank file entry `EMPTY_TEXT`; id taken `ALREADY_EXISTS`; pending `DUPLICATE_REQUEST`; unknown project `NOT_FOUND`; same status `WRONG_STATUS`; resolving a non-pending proposal `REQUEST_NOT_PENDING`; rejecting without a note `REASON_REQUIRED`; approving an open proposal whose id is now taken `ALREADY_EXISTS`; approving returns the project to save (new, `ACTIVE`, or with the target status) and the events (`PROJECT_PROPOSAL_RESOLVED` plus `ITEM_CREATED` or `PROJECT_STATUS_CHANGED` with `from` and `to`); rejecting returns `project=None` and one event. In `test_registry.py`: change the "only the owner registers anything" table so epic creation also accepts a plain orchestrator and still rejects the subagent orchestrator, the agent and the system; project registration stays owner-only. Agent registration: a table over registrar (none, orchestrator profile, agent profile) × actor (owner, plain orchestrator, subagent orchestrator, agent, system) × profile (in scope, extra project, extra task type, `ORCHESTRATOR` kind): only the owner and the in-scope plain orchestrator get `Created`.
- [ ] **Step 2: Run** `uv run pytest tests/domain/test_proposals.py tests/domain/test_registry.py -q` from `backend/`. Expected: FAIL (module missing, epic assertion).
- [ ] **Step 3: Implement** `proposals.py`, the three `EventType`s (values `project_proposed`, `project_proposal_resolved`, `project_status_changed`) and the epic rule (`_may_triage(actor)`: owner, or orchestrator with `via is None`).
- [ ] **Step 4: Run** `uv run pytest -q`, `uv run pyright`, `uv run ruff check --config pyproject.toml . ../tools`. Expected: pass, 0 errors. `test_domain_purity.py` must still pass.
- [ ] **Step 5: Mutation check by hand:** let a subagent propose, let the orchestrator resolve: each must fail a test. **Commit** `feat(domain): add project proposals and orchestrator epics (BOOT-018)`.

### Task 3: Migration and schema

**Files:** create `migrations/versions/0002_project_proposals.py`; modify `schema.py`, `tests/db/test_migrations.py`, `tests/test_app_database.py`.

**Interfaces — Produces:** table `project_proposals(id INTEGER PK AUTOINCREMENT, project_id TEXT NOT NULL, kind TEXT NOT NULL, requested_by TEXT NOT NULL, via TEXT, summary TEXT NOT NULL, files JSON NOT NULL, title TEXT, area TEXT, target_status TEXT, state TEXT NOT NULL, note TEXT)`. No foreign key on `project_id` (an open proposal names a project that does not exist yet). CHECKs: `kind IN ('open_project','change_status')`; `state IN ('pending','approved','rejected')`; `target_status IS NULL OR target_status IN ('active','queued','paused','archived')`; `(kind = 'open_project' AND title IS NOT NULL AND area IS NOT NULL AND target_status IS NULL) OR (kind = 'change_status' AND title IS NULL AND area IS NULL AND target_status IS NOT NULL)`. Unique partial index `one_pending_proposal_per_project` on `project_id` where `state = 'pending'`.

- [ ] **Step 1: Write the failing tests:** add `project_proposals` to `EXPECTED_TABLES`; head revision `0002` in `test_app_database.py`; new tests that insert a proposal of each kind, that a second pending one for the same project is refused, that a `change_status` row with a title is refused, and that a resolved one does not block a new pending one.
- [ ] **Step 2: Run** `uv run pytest tests/db tests/test_app_database.py -q`. Expected: FAIL.
- [ ] **Step 3: Implement** the table in `schema.py` and the hand-written migration `0002` (`down_revision = "0001"`; `downgrade` drops the index and the table).
- [ ] **Step 4: Run** the same tests plus `test_the_migrated_database_matches_the_table_definitions`. Expected: PASS. **Commit** `feat(db): add the project proposals table (BOOT-018)`.

### Task 4: Repository and use cases

**Files:** modify `features/registry/repository.py`, `features/registry/service.py`; create `tests/tasks/test_proposals_service.py`.

**Interfaces — Produces:**
- `RegistryRepository`: `get_project(project_id) -> Project | None`, `add_proposal(p: ProjectProposal) -> ProjectProposal` (returns it with `id`), `get_proposal(proposal_id: int) -> ProjectProposal | None`, `pending_proposal_exists(project_id) -> bool`, `update_proposal(p) -> None` (state and note), `pending_proposals() -> list[ProjectProposal]` (insertion order).
- `RegistryService`: `propose_open_project(actor, project, summary, files) -> Proposed | Rejected`, `propose_project_status(actor, project_id, target, summary, files) -> Proposed | Rejected`, `resolve_project_proposal(actor, proposal_id, approve, note=None) -> Resolved | Rejected` (unknown id `NOT_FOUND`), `change_project_status(actor, project_id, target) -> Created[Project] | Rejected`, `pending_project_proposals(actor) -> list[ProjectProposal]` (owner: all; orchestrator without `via`: its own; everyone else: empty). Each writes in one `UnitOfWork` with `append_events`; a `Rejected` rolls back.

- [ ] **Step 1: Write the failing tests** in `test_proposals_service.py` using the `Env` fixture from `tests/tasks/support.py`: (a) lifecycle: the orchestrator proposes opening `p9` and a status change for `p1`, the owner sees both, approves the first (the project exists and is `ACTIVE`) and rejects the second with a note (the project is unchanged); the log has the expected event types in order and `verify_chain` is ok. (b) `register_agent` through the service: the orchestrator registers an in-scope agent, then the new agent shows in `registry.list_agents()`; the Review Focus 6 cases are rejected with the tables untouched; the service loads the actor's profile with `get_agent(actor.id)`. (c) Review Focus 2: parametrized over every method above and the actors orchestrator-with-`via`, agent, system and the plain orchestrator for the owner-only ones: `Rejected`, tables and event count untouched. (d) Review Focus 3 and 5 through the service, including the rollback leaving the proposal pending. (e) the orchestrator sees only its own pending proposals.
- [ ] **Step 2: Run** `uv run pytest tests/tasks/test_proposals_service.py tests/tasks/test_proposals_properties.py -q`. Expected: FAIL.
- [ ] **Step 3: Implement** the repository methods (SQLAlchemy Core, `files` as JSON) and the service methods on the existing `_finish` pattern; on approval save the project, update the proposal and append all events in the same transaction.
- [ ] **Step 4: Run** `uv run pytest -q`, `uv run pyright`, `uv run ruff check --config pyproject.toml . ../tools`. Expected: clean. **Commit** `feat(registry): add project proposals use cases (BOOT-018)`.

### Task 5: Invariants, review and close

**Files:** create `tests/tasks/test_proposals_properties.py`; modify `docs/STATUS.md` (use the `update-status` skill), `docs/ROADMAP.md` only if it mentions project lifecycle.

- [ ] **Step 1: Write a Hypothesis state machine** over `RegistryService` (owner, orchestrator, a subagent orchestrator, an agent; `max_examples=25`, `stateful_step_count=20`) checking after every step: the chain verifies; at most one pending proposal per project id; every project row's status equals the replay of `item_created` and `project_status_changed` events; no project exists or changes status without an owner event as its last cause; no event of type `project_status_changed` has a non-owner actor; every stored `AGENT` profile registered by an orchestrator is within that orchestrator's scope at registration time (add profile registration to the machine's rules).
- [ ] **Step 2: Run** `uv run pytest tests/tasks/test_proposals_service.py tests/tasks/test_proposals_properties.py -q`. Expected: PASS; fix any gap test-first, never by loosening an assertion.
- [ ] **Step 3: Run the whole check** `python tools/check.py` from the repo root. Expected: `check: OK`.
- [ ] **Step 4: Verify in Docker** if the daemon is running: `docker compose up -d --wait`, `docker compose exec kairos python -m kairos.features.history`, expected `OK`, revision `0002`; `docker compose down` (never `-v`). If Docker is off, say so in the PR.
- [ ] **Step 5: Independent review** of the whole branch with the `reviewer` agent against the spec and golden rules; fix findings test-first.
- [ ] **Step 6: Rewrite `docs/STATUS.md`**, push `git push -u origin feat/BOOT-018-project-proposals`, open the PR (`feat(registry): let the orchestrator propose projects (BOOT-018)`; body: What changed / Why / How it was tested). The owner merges.
