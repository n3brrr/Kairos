# Slice 6 (Dogfood) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (native, the owner's default) to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** From an empty board to one real Kairos task done, with agents asking for access in the app and work fed from `PLAN.md`.

**Architecture:** A new `access` feature (pure rules in `domain/access.py`, one unidentified REST route, owner routes, one MCP tool) over the existing profile and token storage. Owner assignment is two thin routes over `TaskService`. `PLAN.md` sync and the join flow are repo tooling and skills, not product code.

**Tech Stack:** FastAPI, Pydantic v2, SQLAlchemy 2, Alembic, SQLite; React, TanStack Query, Vitest; stdlib-only Python for `tools/`.

**Spec:** [`../specs/2026-12-07-stage-1-slice-6-dogfood-design.md`](../specs/2026-12-07-stage-1-slice-6-dogfood-design.md)

## Global Constraints

- Rules live in `domain/` (stdlib only); `events` is append-only; agents never approve, cancel or delete.
- No secret or hash in any response, event, log or session output. Only SHA-256 hex of a secret is stored.
- Pending enrolment requests: at most **5**; they expire after **1 hour**. Reserved ids: `owner`, `system`.
- UI strings only in `frontend/src/messages.ts`; `schema.d.ts` only via `uv run --project backend python tools/gen_api_types.py`.
- TDD. `python tools/check.py` passes before each PR. `git add` by name. The owner merges.
- Work in one worktree per PR from `origin/main`: BOOT-049 (Tasks 1–2), BOOT-050 (3–6), BOOT-051 (7–8), BOOT-052 (9). Each PR starts after the previous one is merged, and updates `docs/STATUS.md`, `docs/bootstrap-tasks.md` and `CLAUDE.md` where it changes them.
- Reviews: the `reviewer` agent once per PR with code; the `unslop` design audit first on BOOT-049 and BOOT-051 (UI).

## Review Focus

1. The owner registers the same id while a request for it waits: approving is refused and writes nothing (Task 5).
2. A request approved from a screen older than its hour: refused, no profile, no token (Task 5).
3. A request naming a project that does not exist: the card shows it, approving is refused with the project named (Task 5).
4. `join` pointed at another server (the demo on 8001) must not overwrite a working secret (Task 8).
5. No agent to assign, or the agent list fails: the task page says so instead of an empty selector (Task 2).

---

## PR BOOT-049: the owner assigns

### Task 1: Assign and unassign routes

**Files:** Modify `backend/src/kairos/features/tasks/api.py`, `backend/tests/rest/test_csrf_everywhere.py`; create `backend/tests/rest/test_assign_api.py`; regenerate `frontend/src/api/schema.d.ts`.

**Interfaces:** Consumes `TaskService.assign_task(actor, task_id, agent_id)`, `TaskService.unassign_task(actor, task_id, reason)`. Produces `POST /api/tasks/{task_id}/assign` (`{agent_id: Identifier}`, operation `assign_task`) and `POST /api/tasks/{task_id}/unassign` (`{reason: CleanText}`, operation `unassign_task`), both returning `TaskResponse`.

- [ ] Write failing tests (fixtures `api`, `task_id`; register `a1` through `POST /api/agents` with types `["chore"]`, projects `["p1"]`):
  - `test_the_owner_assigns_a_ready_task`: move to `ready`, assign → `200`, `assignee == "a1"`.
  - `test_assigning_out_of_scope_is_refused`: agent without project `p1` → code `out_of_scope`, event count unchanged.
  - `test_assigning_a_backlog_task_is_refused`: code `wrong_status`.
  - `test_an_unknown_agent_is_not_found`: `404`, `not_found`.
  - `test_unassign_needs_a_reason`: `{"reason": "  "}` → `422`; with a reason → `assignee is None`.
- [ ] Add both paths to `ROUTES` in `test_csrf_everywhere.py`.
- [ ] Run `uv run pytest tests/rest -q` in `backend/`: the new tests fail with `404`/`405`.
- [ ] Add `AssignRequest`, `UnassignRequest` (both `Strict`) and the two routes, shaped like `move_task`.
- [ ] Run again: PASS. Regenerate types.
- [ ] Commit `feat(tasks): let the owner assign and unassign (BOOT-049)`.

### Task 2: The assignee control on the task page

**Files:** Create `frontend/src/features/task/Assignee.tsx`, `Assignee.test.tsx`; modify `Properties.tsx`, `task.css`, `frontend/src/api/queries.ts`, `frontend/src/messages.ts`, `frontend/e2e/` (extend scenario `taskPage`).

**Interfaces:** Produces `useAssignTask(): (taskId, agentId) => Promise<Task>`, `useUnassignTask(): (taskId, reason) => Promise<Task>` (both refresh like `useUpdateTask`), and `<Assignee task={task} />`.

Behaviour: `ready` without assignee → a selector of profiles with `kind === "agent"` plus "Assign"; `ready` with assignee → name plus "Remove", which opens a `Dialog` asking the reason; any other status → name only, as today. A refusal shows in `role="alert"` with the server's message.

- [ ] Write failing tests with `renderApp` and `mockFetch`: assigning sends `{"agent_id":"a1"}`; the orchestrator profile is not offered; removing sends `{"reason":"..."}` and is disabled while the reason is blank; a `409` message appears in an alert; an `in_progress` task shows no button; no agent profiles → the text `messages.task.noAgents`; a failing `GET /api/agents` → `messages.task.agentsUnread`, no selector.
- [ ] Run `pnpm test Assignee` in `frontend/`: FAIL.
- [ ] Implement the hooks and the component; use it in the assignee row of `Properties`.
- [ ] Run again: PASS. Run `pnpm e2e` against the demo (CLAUDE.md "Demo server").
- [ ] Commit `feat(ui): assign a task from its page (BOOT-049)`; audit, review, PR.

---

## PR BOOT-050: access requests

### Task 3: An approved project reaches its proposer

**Files:** Modify `backend/src/kairos/domain/proposals.py`, `domain/events.py`, `features/registry/service.py`, `tests/domain/test_proposals.py`; add a case to `tests/mcp_server/test_orchestrator_write_tools.py`.

**Interfaces:** `decide_resolve_project_proposal(actor, proposal, approve, note, project, id_taken, proposer: AgentProfile | None = None)`; `Resolved` gains `profile: AgentProfile | None = None` (the profile to save). New `EventType.AGENT_SCOPE_WIDENED = "agent_scope_widened"`, entity the agent id, payload `{"project_ids": [...], "task_types": [...]}` (what was added).

- [ ] Failing tests: approving `OPEN_PROJECT` returns `profile.allowed_project_ids` containing the new id plus a scope event; rejecting and `CHANGE_STATUS` return `profile is None`; end to end, an orchestrator that proposed `p2` can `orchestrator_create_epic` in it after approval and not before.
- [ ] Run, see them fail; implement (the service loads `uow.registry.get_agent(proposal.requested_by)` and saves `decision.profile`); run: PASS.
- [ ] Commit `feat(registry): give the proposer access to its approved project (BOOT-050)`.

### Task 4: `domain/access.py`

**Files:** Create `backend/src/kairos/domain/access.py`, `tests/domain/test_access.py`; modify `domain/decision.py` (`TOO_MANY_PENDING = "too_many_pending"`), `domain/events.py` (`ACCESS_REQUESTED`, `ACCESS_RESOLVED`), `adapters/http/errors.py` (`429`).

**Interfaces (Produces):**

```python
class AccessKind(StrEnum): ENROL = "enrol"; WIDEN = "widen"
class AccessState(StrEnum): PENDING; APPROVED; REJECTED; EXPIRED
PENDING_LIMIT = 5
EXPIRES_AFTER = timedelta(hours=1)          # enrolments only
RESERVED_IDS = frozenset({"owner", "system"})

@dataclass(frozen=True)
class AccessRequest:
    id: str                    # "acc_" + 16 hex
    kind: AccessKind
    agent_id: str
    agent_kind: ActorKind
    task_types: frozenset[str]
    project_ids: frozenset[str]
    requested_at: datetime
    token_hash: str | None = field(default=None, repr=False)
    state: AccessState = AccessState.PENDING
    note: str | None = None

@dataclass(frozen=True)
class AccessResolved:
    request: AccessRequest
    profile: AgentProfile | None   # to save; None when rejected
    events: tuple[Event, ...]

def access_code(token_hash: str) -> str            # first 6 characters, upper case
def is_expired(request: AccessRequest, now: datetime) -> bool
def decide_request_enrolment(request, id_taken: bool, pending_for_id: bool, pending_count: int) -> Event | Rejected
def decide_request_widen(actor, profile: AgentProfile | None, request, pending_for_id: bool) -> Event | Rejected
def decide_resolve_access(actor, request: AccessRequest | None, approve: bool, note: str | None,
    profile: AgentProfile | None, known_projects: frozenset[str], known_types: frozenset[str],
    now: datetime) -> AccessResolved | Rejected
```

- [ ] Failing table tests, one row each:
  - enrolment refused: reserved id (`field_not_allowed`), id taken (`already_exists`), pending for the id (`duplicate_request`), 5 pending (`too_many_pending`), kind `owner` or `system`. The event's actor is `Actor(ActorKind.SYSTEM, "system")` and its payload holds no hash.
  - widen refused: actor with `via`, no profile, nothing new asked (`field_not_allowed`), pending already.
  - resolve refused: not the owner (before revealing existence), unknown, not pending, expired enrolment, rejection without note, unknown project (message names it) or type, enrolment whose id now has a profile, widen whose profile is gone.
  - approve: enrolment gives a profile with the asked scope and `queue_limit` 3 and events `AGENT_REGISTERED`, `ACCESS_RESOLVED`; widen gives the union, keeps `queue_limit`, events `AGENT_SCOPE_WIDENED`, `ACCESS_RESOLVED`.
- [ ] Run, FAIL; implement; run `uv run pytest tests/domain -q`: PASS (purity and `actor.kind` structural tests included).
- [ ] Commit `feat(domain): add access request rules (BOOT-050)`.

### Task 5: Storage and `AccessService`

**Files:** Create `backend/src/kairos/features/access/{__init__,repository,service}.py`, `adapters/db/migrations/versions/0005_access_requests.py`, `tests/access/test_access_service.py` (no `__init__` clash: folder `tests/access`); modify `adapters/db/schema.py`, `features/tasks/unit_of_work.py` (`uow.access`), `tests/db/test_migrations.py`.

**Interfaces:** Table `access_requests` (columns as `AccessRequest`, sets as sorted JSON), unique index on `agent_id` where `state = 'pending'`.

```python
class AccessService:                      # (engine, clock, new_id)
    def request_enrolment(self, agent_id: str, agent_kind: ActorKind, task_types: frozenset[str],
                          project_ids: frozenset[str], token_hash: str) -> AccessRequest | Rejected
    def request_widen(self, actor: Actor, task_types: frozenset[str], project_ids: frozenset[str]) -> AccessRequest | Rejected
    def resolve(self, actor: Actor, request_id: str, approve: bool, note: str | None) -> AccessRequest | Rejected
    def pending(self, actor: Actor) -> list[AccessRequest] | Rejected     # owner only, expired ones left out
```

Each write is one transaction. Requesting first marks expired enrolments `EXPIRED`. Approving an enrolment saves the profile, inserts the token row with the stored hash and appends `TOKEN_ISSUED` (build it with `decide_issue_token`). A duplicate hash is `already_exists`, with nothing saved.

- [ ] Failing tests with a fake clock:
  - approve → `TokenService.authenticate(secret)` returns the actor; before approval and after rejection it returns `None`.
  - Review Focus 1, 2 and 3: owner registers `a1` first → refused, no token row; clock +61 min → refused, nothing saved; unknown project `nope` → message contains `nope`.
  - five pending refuses the sixth; after +61 min it is accepted.
  - history verifies after a full request and approval, and no event payload contains the hash.
- [ ] Run, FAIL; implement; `uv run pytest -q`: PASS.
- [ ] Commit `feat(access): store and decide access requests (BOOT-050)`.

### Task 6: The door, the owner routes, the MCP tool and ADR-0009

**Files:** Create `features/access/api.py`, `tests/rest/test_access_api.py`, `docs/adr/0009-agents-request-their-own-access.md` (`new-adr` skill; ADR-0005 stays); modify `features/auth/guard.py`, `main.py`, `features/mcp/agent_tools.py` and `services.py`, `.claude/agents/orchestrator.md` (add `mcp__kairos__request_access`), `tests/auth/test_guard.py`, `tests/rest/test_csrf_everywhere.py`, `CLAUDE.md`, `schema.d.ts`.

**Interfaces:** `ENROL_ROUTE = ("POST", "/api/access-requests")` in `PUBLIC_ROUTES`; the guard answers `403 bad_origin` when that route carries **any** `Origin` header.

- `POST /api/access-requests` (public): `{agent_id: Identifier, kind: "agent"|"orchestrator", task_types: Identifier[] (≤20), project_ids: Identifier[] (≤20), token_hash: ^[0-9a-f]{64}$}` → `{id, code}`.
- `GET /api/access-requests` (owner) → `AccessRequestResponse[]`: `{id, kind, agent_id, agent_kind, task_types, project_ids, requested_at, code: str | None}`.
- `POST /api/access-requests/{id}/resolve` (owner) with the existing `ResolveRequest`.
- MCP `request_access(task_types: list[Identifier], project_ids: list[Identifier])` → the request without `code`.

- [ ] Failing tests: anonymous post without `Origin` is accepted; with `Origin: http://localhost:8000` or `null` → `403`, nothing written; anonymous `GET` and resolve → `401`; no response contains `token_hash`; extra field → `422`; MCP: an agent's `request_access` appears in the owner's list, a `--via` token is refused. Rename the allow-list test to `..._health_login_and_enrolment`; add resolve to the CSRF `ROUTES`.
- [ ] Run, FAIL; implement; `python tools/check.py`: PASS.
- [ ] Commit `feat(access): add the request door and the MCP tool (BOOT-050)`; review, PR.

---

## PR BOOT-051: deciding and joining

### Task 7: Access requests in "Needs you"

**Files:** Create `frontend/src/features/dashboard/AccessItem.tsx`, `Access.test.tsx`; modify `decisions.ts`, `NeedsYou.tsx`, `RequestDetails.tsx`, `ProposalItem.tsx`, `api/queries.ts`, `api/derive.ts`, `features/shell/Sidebar.tsx`, `Stats.tsx`, `messages.ts`, `test/board.ts`, `e2e/`, `tools/demo/seed.py` (one pending enrolment).

**Interfaces:** `AccessDecision = Shared & {kind: "access"; access: AccessRequestResponse}` joins `Decision`, ranked with projects; `useAccessRequests()`, `useResolveAccess()`; `pendingCount(approvals, proposals, access)`; `DECIDED` gains `"access"`, `"agents"`, `"tokens"`.

The card shows: agent id, kind (an orchestrator is named as such, visibly), projects, task types, the code for an enrolment, and age. An "open project" proposal card also says that approving gives `requested_by` access to it.

- [ ] Failing tests: the card shows the code and projects; approve sends `{"approve":true}`; reject needs a note; the "access" filter; the sidebar count includes it; the proposal card's sentence; a failed access list does not show "nothing to decide".
- [ ] `pnpm test Access` FAIL → implement → PASS; `pnpm e2e`.
- [ ] Commit `feat(ui): decide access requests (BOOT-051)`.

### Task 8: The `join` and `start` command

**Files:** Create `tools/kairos_agent.py`, `tools/tests/test_kairos_agent.py`, `.claude/skills/join-kairos/SKILL.md`; modify `CLAUDE.md` ("Connect an agent").

**Interfaces:** Stdlib only.

- `python tools/kairos_agent.py join ID [--orchestrator] [--types a,b] [--projects x,y] [--url URL]` (default `http://127.0.0.1:8000`; default types `bug,feature,chore,research`). Posts the request, then writes `<home>/agents/ID.json` `{secret, kind, url}`; `<home>` is `KAIROS_HOME` or `~/.kairos`. Prints `Request sent. Code: XXXXXX`. Exit `0`; `1` refused (server message, file untouched); `2` server unreachable.
- `python tools/kairos_agent.py start ID [-- ARGS]` sets `KAIROS_TOKEN` and runs `claude`, adding `--agent orchestrator` for an orchestrator. Exit `2` if there is no file or no `claude`.

- [ ] From the BOOT-050 review: generate the secret with `secrets.token_urlsafe(32)` (the server sees only the hash, so it cannot judge it), and print a code only when the server accepted the request.
- [ ] Failing tests (against a local `http.server` stub; `subprocess.run` replaced): the secret passes `kairos.domain.tokens.well_formed`, the posted hash is its SHA-256; the secret appears in neither stdout nor stderr; a refusal leaves an existing file byte-for-byte; Review Focus 4: a file whose `url` differs from `--url` is not overwritten (exit `1`, no request sent); an `ID` that is not an identifier (`../x`) is refused before touching the disk; `start` passes the variable and the flag.
- [ ] `uv run --project backend pytest tools/tests/test_kairos_agent.py -q` FAIL → implement → PASS.
- [ ] Write the skill: ask for id, kind and projects if not given, run `join`, tell the owner the code and the `start` line; never read or print the file.
- [ ] `python tools/check.py`; commit `feat(tools): let a session ask to join Kairos (BOOT-051)`; audit, review, PR.

---

## PR BOOT-052: the plan file and the loop

### Task 9: `PLAN.md`, `sync-plan` and the working loop

**Files:** Create `PLAN.md` (title, the format of spec §4, no entries), `.claude/skills/sync-plan/SKILL.md`; modify `CLAUDE.md`, `docs/GLOSSARY.md`, `tools/tests/test_claude_config.py`.

The skill fixes: an entry without `KAI-<n>` is proposed with `propose_task` (`project_id` `kairos`, criteria ids `c1`…, optional `epic:` field as `parent_id`) using the highest number in the file plus one, trying the next on `already_exists`, and the id is written back at once; each known id is read with `get_task` and only its `status:` is rewritten; `not_found` leaves the entry as it is; entries are never removed; nothing else in Kairos is changed.

- [ ] Failing structural test: both skills exist with `name` and `description` frontmatter, and `PLAN.md` exists.
- [ ] Write the files and the `builder` loop of spec §5 in `CLAUDE.md`; `python tools/check.py` PASS.
- [ ] Commit `docs: add PLAN.md, its sync skill and the working loop (BOOT-052)`; PR.

---

### Task 10: The first day (with the owner, after BOOT-052 is merged)

- [ ] Follow spec "The first day" steps 1–6 on the real container (`docker compose up -d --wait --build`).
- [ ] Verify: `docker compose exec kairos python -m kairos.features.history` prints `OK`.
- [ ] Write friction in `docs/FEATURES.md`; mark stage 1 done in `docs/ROADMAP.md`; rewrite `docs/STATUS.md`.
