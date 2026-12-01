# Stage 1, Slice 4: MCP, Agents and Tokens Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (native is the owner's default) or superpowers:subagent-driven-development to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Agents connect to Kairos over MCP with a token of their own and call the same use cases as an `Actor` the server builds from that token; a subagent of the orchestrator can never run an orchestrator-only write.

**Architecture:** A pure rule set (`domain/tokens.py`, `effective_kind`) decides issue, revoke and who an actor is; `features/tokens/` stores SHA-256 hashes and authenticates a bearer into an `Actor` per request; `features/mcp/` mounts the official SDK at `/mcp` behind an auth middleware, and every tool is a thin translation of an existing use case or query. A hook and agent definitions (the client side) ship in PR C after a measured spike.

**Tech Stack:** Python 3.13, FastAPI, Pydantic v2, SQLAlchemy 2 Core, Alembic, the official `mcp` SDK (new; `2.3.0` in the spike), pytest, Hypothesis.

**Spec:** [`../specs/2026-12-01-stage-1-slice-4-mcp-agents-tokens-design.md`](../specs/2026-12-01-stage-1-slice-4-mcp-agents-tokens-design.md), the owner-approved design (PR #28); also the slice 3 design §7, ADR-0005, ADR-0007 and design `2026-11-26-kairos-design.md` §6.3, §6.7 to §6.9, §8, §9.

## Global Constraints

- Three pull requests, in order, each branched from `origin/main` after the previous one is merged: **A** Tasks 1 to 6 (`feat/BOOT-026-agent-tokens`), **B** Tasks 7 to 11 (`feat/BOOT-027-mcp-agent-tools`), **C** Tasks 12 to 17 (`feat/BOOT-028-orchestrator-harness`). This plan is BOOT-025.
- Token: `kai_` plus 43 URL-safe base64 characters (256 bits), stored only as its SHA-256 hex; public handle `tok_` plus 16 hex characters. **The secret appears once, on the terminal of `token issue`**; never in an event, a log line, a listing, a response or an error.
- One active token per (`agent_id`, `via`). Tokens do not expire; they are revoked, and a revoked token fails on its **next** request. `last_used_at` is refreshed at most once a minute.
- The `Actor` is built only by `actor_for(profile, token)`: `kind` and `id` from the stored profile, `via` from the stored token. A client-sent kind, id or `via` is never read.
- An `ORCHESTRATOR` actor with `via` set is an `AGENT` for **every write** (`effective_kind`); reads are not narrowed.
- `/mcp`: bearer on every request; a foreign `Origin` is `403`, a foreign `Host` is `421`, a missing, malformed, unknown or revoked token is `401`; every response `Cache-Control: no-store`; same process and port `8000`, `127.0.0.1` only. The owner's cookie opens nothing under `/mcp`; a bearer token opens nothing under `/api`.
- Every tool starting with `orchestrator_` is reserved for the orchestrator; no permission lives in a tool (golden rule 1).
- The whole slice spends at most **6** `claude -p` runs on the cheapest model: 1 in Task 11, 5 in Task 12. The builder never edits `~/.claude.json`.
- Never edit migrations `0001` to `0003`; the new one is `0004`. The only new dependency is `mcp`, added with `uv add --project backend mcp`. English everywhere; commits end with the `Co-Authored-By` line; `python tools/check.py` passes before each PR.

## Review Focus

1. A token shown or stored anywhere but the issue output: events, `token list`, error bodies, tool results, logs, exceptions that print their arguments, the database (only hashes).
2. A revoked token, a token whose profile was deleted or whose profile kind changed, two tokens for one (agent, `via`), two issues racing: `401` or a refusal, never an `Actor` with stale rights.
3. Authorization header variants: `bearer` in lower case, extra spaces, empty value, two headers, the token in the query string, a 10 MB header: `401` or `400`, never `500`, and never accepted.
4. Default deny on `/mcp`: every method, `/mcp/`, `/mcp/x`, `HEAD`, `OPTIONS`, a huge body, without a valid token.
5. Tool inputs with a blank or huge id, a NUL byte, a lone surrogate, an id no URL could hold, a task the actor may not see: a readable tool error, never a crashed session, a stack trace or a write.
6. An orchestrator token with `via` calling every orchestrator-only write, and an agent token calling every `orchestrator_*` tool: refused by the domain, nothing written.

---

## File Structure

- PR A: `domain/actor.py` (`effective_kind`), `domain/tokens.py`, `domain/events.py` (two members), `domain/model.py` (`is_identifier`), `adapters/db/schema.py` and `migrations/versions/0004_agent_tokens.py`, `features/tokens/{repository,service}.py`, `features/agents/{cli,__main__}.py`, `features/tasks/unit_of_work.py` (adds `tokens`). Tests: `tests/domain/`, `tests/tokens/` (own `conftest.py`).
- PR B: `features/mcp/{auth,server,results,agent_tools}.py`, `main.py` (mount), `.mcp.json`. Tests: `tests/mcp/`.
- PR C: `features/mcp/orchestrator_tools.py`, `tools/hooks/guard_orchestrator.py`, `.claude/settings.json`, `.claude/agents/*.md`, `docs/adr/0008-subagent-identity.md`, `tools/tests/test_guard_orchestrator.py`, `tools/tests/fixtures/`.
- Docs each PR: `CLAUDE.md` (command table, connect recipe), `docs/STATUS.md`, `docs/bootstrap-tasks.md`, `docs/ROADMAP.md` when a slice moves.

---

# PR A: tokens and identity

### Task 1: Subagents are agents for every write

**Files:** modify `domain/actor.py`, `domain/{policy,assignment,changes,approval,subtasks,gates,proposals,registry,visibility}.py`, `features/tasks/service.py`; create `tests/domain/test_effective_kind.py`, `tests/domain/test_orchestrator_only_writes.py`, `tests/domain/test_no_direct_actor_kind.py`; update `tests/domain/test_visibility.py` and `tests/tasks/test_registry_queries.py`.

**Interfaces — Produces:** `effective_kind(actor: Actor) -> ActorKind`: `AGENT` for an `ORCHESTRATOR` with `via` set; the actor's own kind otherwise. `is_plain_orchestrator` becomes `effective_kind(actor) is ActorKind.ORCHESTRATOR`.

- [ ] **Step 1: Write the failing tests.** `test_effective_kind`: a table (owner, agent, system, orchestrator, orchestrator with `via`, agent with `via`) with hand-written results. `test_orchestrator_only_writes`: a hand-written table over {owner, orchestrator session, orchestrator with `via`, agent, agent with `via`} × {triage move `proposed → backlog`, `decide_assign`, `decide_unassign`, `decide_add_dependency`, `decide_remove_dependency`, `decide_create_epic`, `decide_register_agent`, `decide_propose_open_project`, `decide_propose_project_status`}: owner and the orchestrator session are allowed where the policy says so; every other row is `NOT_PERMITTED`. `test_no_direct_actor_kind`: fails when `\bactor\.kind\b` appears in any `domain/*.py` except `actor.py` and `visibility.py`, or in `features/tasks/service.py`.
- [ ] **Step 2: Run** `uv run pytest tests/domain -q` from `backend/`. Expected: FAIL (`effective_kind` missing, direct reads found).
- [ ] **Step 3: Implement** `effective_kind` in `domain/actor.py`, and replace every `actor.kind` in the listed decision modules and `TaskService._gate_context` by `effective_kind(actor)`; leave `visibility.py` reading `actor.kind` (reads are not narrowed) and bring `_sees_whole_registry` in line: `actor.kind in (OWNER, ORCHESTRATOR)`, so a subagent reads what its session reads. Update the two existing tests that encoded the old subagent read rule.
- [ ] **Step 4: Run** `uv run pytest -q`, `uv run pyright`, `uv run ruff check --config pyproject.toml . ../tools`. Expected: green. A test that encoded the old behaviour for writes is updated with a ledger `Ruling:`; the mutation check is to make one orchestrator-only write ignore `effective_kind` and see the table test fail.
- [ ] **Step 5: Commit** `feat(domain): treat a subagent of the orchestrator as an agent for every write (BOOT-026)`.

### Task 2: Token rules, pure

**Files:** create `domain/tokens.py`, `tests/domain/test_tokens.py`; modify `domain/events.py`, `domain/model.py`, `adapters/http/edges.py`.

**Interfaces — Produces:**
- `EventType.TOKEN_ISSUED = "token_issued"`, `EventType.TOKEN_REVOKED = "token_revoked"`.
- `is_identifier(value: str) -> bool` in `domain/model.py` (the pattern `[A-Za-z0-9][A-Za-z0-9._:-]{0,127}`, moved out of `edges.py`, which now calls it).
- `TOKEN_PREFIX = "kai_"`, `HANDLE_PREFIX = "tok_"`, `TOUCH_EVERY = timedelta(seconds=60)`; `AgentToken(id: str, agent_id: str, via: str | None, created_at: datetime, last_used_at: datetime | None, revoked_at: datetime | None)` frozen dataclass.
- `well_formed(token: str) -> bool` (`kai_` plus exactly 43 URL-safe base64 characters).
- `decide_issue_token(actor: Actor, token_id: str, profile: AgentProfile | None, via: str | None, active_exists: bool) -> Event | Rejected`: owner only (`NOT_PERMITTED`), profile missing `NOT_FOUND`, an invalid `via` `FIELD_NOT_ALLOWED`, an active token for (agent, `via`) `ALREADY_EXISTS`; the event is `TOKEN_ISSUED`, entity = the token id, payload `{agent_id, via}`.
- `decide_revoke_token(actor: Actor, token: AgentToken | None) -> Event | Rejected`: owner only, unknown `NOT_FOUND`, already revoked `WRONG_STATUS`; event `TOKEN_REVOKED`.
- `should_touch(now: datetime, last_used_at: datetime | None) -> bool`; `actor_for(profile: AgentProfile, token: AgentToken) -> Actor`.

- [ ] **Step 1: Write the failing tests:** each decision over every actor kind and every rejection; `well_formed` over garbage, a 42- and a 44-character secret, a wrong prefix, padding and whitespace; `should_touch` at 59 s and 60 s and for `None`; `actor_for` as a Hypothesis property: for any profile and token, the result's `kind` and `id` equal the profile's and its `via` equals the token's; a payload never contains a secret field.
- [ ] **Step 2: Run** `uv run pytest tests/domain/test_tokens.py -q`. Expected: FAIL. **Step 3: Implement.** **Step 4: Run** the suite, pyright, ruff. **Commit** `feat(domain): add the agent token rules (BOOT-026)`.

### Task 3: Migration `0004` and the repository

**Files:** modify `adapters/db/schema.py`, `features/tasks/unit_of_work.py`; create `migrations/versions/0004_agent_tokens.py`, `features/tokens/__init__.py`, `features/tokens/repository.py`, `tests/tokens/{__init__,conftest,test_repository}.py`; update `tests/db/test_migrations.py` and `test_schema.py`.

**Interfaces — Produces:** table `agent_tokens(id PK, agent_id NOT NULL → agents.id, via, token_hash NOT NULL UNIQUE, created_at NOT NULL, last_used_at, revoked_at)`, a partial unique index on (`agent_id`, `coalesce(via, '')`) `WHERE revoked_at IS NULL`, and `CHECK (via IS NULL OR length(via) > 0)`. `TokenRepository(conn)`: `add(token: AgentToken, token_hash: str) -> None`, `get(token_id: str) -> AgentToken | None`, `get_by_hash(token_hash: str) -> AgentToken | None`, `active_exists(agent_id: str, via: str | None) -> bool`, `revoke(token_id: str, at: datetime) -> None`, `touch(token_id: str, at: datetime) -> None`, `list_all() -> list[AgentToken]` (never a hash). `UnitOfWork.tokens: TokenRepository`.

- [ ] **Step 1: Write the failing tests:** the migration reaches `0004` and downgrades; the schema matches the metadata (`compare_metadata`); the partial index refuses a second active token for (agent, `via`) including `via IS NULL`, and allows it once the first is revoked; a token for an unknown agent is refused by the foreign key; the repository round trip returns timezone-aware datetimes and no hash.
- [ ] **Step 2: Run** `uv run pytest tests/db tests/tokens -q`. Expected: FAIL. **Step 3: Implement.** **Step 4: Run** the suite, pyright, ruff. **Commit** `feat(db): add the agent tokens table (BOOT-026)`.

### Task 4: `TokenService`

**Files:** create `features/tokens/service.py`, `tests/tokens/test_service.py`.

**Interfaces — Consumes:** Tasks 2 and 3. **Produces:** `default_secret() -> str` (`kai_` + `secrets.token_urlsafe(32)`); `Issued(token_id: str, agent_id: str, via: str | None, secret: str)` with `secret` excluded from `repr`; `TokenService(engine: Engine, clock: Clock, new_id: NewId, new_secret: Callable[[], str] = default_secret)` with `issue(actor: Actor, agent_id: str, via: str | None = None) -> Issued | Rejected`, `revoke(actor: Actor, token_id: str) -> AgentToken | Rejected`, `list_tokens(actor: Actor) -> list[AgentToken] | Rejected` (owner only), `authenticate(bearer: str) -> Actor | None`.

- [ ] **Step 1: Write the failing tests:** issue then authenticate returns `actor_for(...)` and appends one `token_issued` event whose payload has no secret; revoke then authenticate is `None` on the very next call; a deleted or kind-changed profile makes its token unusable; a token with `via` yields an actor with `via` set and an orchestrator profile yields `kind=ORCHESTRATOR`; `well_formed` garbage, empty and 10 000-character strings return `None` without a query; two `issue` calls racing for one (agent, `via`) leave one `Issued` and one `ALREADY_EXISTS` (barrier, as the auth race tests do); `last_used_at` moves at most once a minute with an injected clock; the secret is in no event payload, no `repr`, no `list_tokens` row and no log record (`caplog`); every refused `Rejected` path writes nothing. **Mutation checks that must fail the suite:** skipping the revoked check, and letting `authenticate` read the kind from anywhere but the profile.
- [ ] **Step 2: Run** `uv run pytest tests/tokens -q`. Expected: FAIL. **Step 3: Implement** with one transaction per write (`UnitOfWork`, events in the same transaction, `IntegrityError` from the partial index translated to `ALREADY_EXISTS`); `authenticate` reads on a plain connection and only writes to touch. **Step 4: Run** the suite, pyright, ruff. **Commit** `feat(tokens): issue, revoke and authenticate agent tokens (BOOT-026)`.

### Task 5: The local command

**Files:** create `features/agents/{__init__,__main__,cli}.py`, `tests/tokens/test_cli.py`.

**Interfaces — Produces:** `main(argv: Sequence[str] | None = None) -> int` for `python -m kairos.features.agents token issue AGENT_ID [--via NAME]`, `token revoke TOKEN_ID`, `token list`, each with `--data-dir PATH`. It acts as `OWNER_ACTOR`. Exit `0` done, `1` refused (message on stderr), `2` no data folder. `issue` prints the handle and the secret once, plus "It cannot be shown again."

- [ ] **Step 1: Write the failing tests** (`capsys`, a temporary data folder, an injected clock): issue prints a well-formed secret exactly once and `list` never does; revoke of an unknown id exits `1`; a missing folder exits `2`; the database holds the hash, not the secret; `issue` for an unknown agent exits `1`.
- [ ] **Step 2: Run** `uv run pytest tests/tokens/test_cli.py -q`. Expected: FAIL. **Step 3: Implement** like `features/owner/cli.py` (migrate, then use `TokenService`). **Step 4: Run** the suite, pyright, ruff. **Commit** `feat(agents): add the local token command (BOOT-026)`.

### Task 6: Close PR A

**Files:** `CLAUDE.md` (command table row for the token command), `docs/STATUS.md`, `docs/bootstrap-tasks.md`.

- [ ] **Step 1: Run** `python tools/check.py` from the repo root. Expected: `check: OK`.
- [ ] **Step 2: Verify in Docker** (`docker compose -p boot026 up -d --build --wait`): create the owner, register an agent through `POST /api/agents` with the session, `token issue` it inside the container, `token list`, `token revoke`, and read the database: only a hash is stored; `history` prints `OK`; revision `0004`. Stop with `docker compose -p boot026 down` (never `-v`).
- [ ] **Step 3: Independent review** of the whole branch; fix Critical and Important test-first. **Step 4:** rewrite `docs/STATUS.md`, push, open PR A. The owner merges.

---

# PR B: `/mcp` and the agent tools

### Task 7: The door

**Files:** `uv add --project backend mcp`; create `features/mcp/{__init__,auth,server}.py`, `tests/mcp/{__init__,conftest,test_door}.py`; modify `main.py`.

**Interfaces — Produces:** `current_actor: ContextVar[Actor]` and `McpAuthMiddleware(app, tokens: TokenService, allowed_origins: list[str], allowed_hosts: list[str])` in `features/mcp/auth.py`; `build_mcp_app(services: McpServices) -> ASGIApp` in `server.py` (the SDK's Streamable HTTP server, stateless, mounted at `/mcp` in `create_app`); `McpServices(tasks: TaskService, registry: RegistryService, queries: TaskQueries, registry_queries: RegistryQueries, new_id: NewId)`. `tests/mcp/conftest.py` offers the `app` and logged-in fixtures of `tests/rest`, a helper that issues a token for a seeded agent, and a real SDK client over an in-process transport.

- [ ] **Step 1: Write the failing tests:** the matrix of Review Focus 3 and 4 with a plain `TestClient`; `Origin` foreign `403`, `Host` foreign `421`, no token `401`, a revoked token `401` on the next call; the owner's cookie does not open `/mcp` and a bearer token does not open `/api/tasks`; two different tokens on one connection are two identities (per request, not per session); a client-sent `via` or kind is ignored; `Cache-Control: no-store`; a real SDK client lists tools with a valid token and fails to connect without one. **Mutation checks that must fail the suite:** removing the middleware, and reading `via` from a client header.
- [ ] **Step 2: Run** `uv run pytest tests/mcp -q`. Expected: FAIL. **Step 3: Implement.** Read the installed SDK's documentation for the stateless Streamable HTTP wiring and its lifespan. **Step 4: Run** the suite, pyright, ruff. **Commit** `feat(mcp): add the authenticated /mcp endpoint (BOOT-027)`.

### Task 8: Tool plumbing

**Files:** create `features/mcp/results.py`, `tests/mcp/test_results.py`; modify `adapters/http/errors.py`, `features/mcp/server.py`.

**Interfaces — Produces:** `problem_of(rejected: Rejected) -> Problem` in `adapters/http/errors.py` (`problem_response` uses it); `refuse(rejected: Rejected) -> NoReturn` in `results.py`, which raises the SDK's tool error whose text is the `Problem` JSON; `unwrap[T](result: T | Rejected) -> T` calling it; `visible_tools(actor: Actor, names: Iterable[str]) -> list[str]` hiding `orchestrator_*` unless `effective_kind(actor) is ORCHESTRATOR`. Any other exception in a tool answers a generic tool error and is logged without its arguments.

- [ ] **Step 1: Write the failing tests:** every `RejectionCode` reaches the client as a tool error whose JSON validates as `Problem`, gates included; an unexpected exception shows no stack trace and no argument values; `tools/list` per actor kind. **Step 2: Run** `uv run pytest tests/mcp -q`. Expected: FAIL. **Step 3: Implement.** **Step 4: Run** the suite, pyright, ruff, and `tests/rest` (the refactor must keep it green). **Commit** `feat(mcp): translate refusals into readable tool errors (BOOT-027)`.

### Task 9: Agent read tools

**Files:** create `features/mcp/agent_tools.py`, `tests/mcp/test_agent_read_tools.py`.

**Interfaces — Produces:** tools `get_context()` → `{profile: AgentResponse, tasks: list[TaskResponse], in_progress: str | None}` (its assigned tasks, so `in_review` ones stand for requests waiting on the owner), `list_my_tasks(status: Status | None)` → `list[TaskResponse]`, `get_task(task_id: Identifier)` → `TaskResponse`, reusing the REST response models; all through `TaskQueries` with `current_actor`.

- [ ] **Step 1: Write the failing tests** (real client, seeded agents a1 and a2, orchestrator): an agent sees its assigned tasks and not another's (`not_found`, same text as a missing task); `get_context` lists its profile and no token field; a task id no URL could hold is a tool error. **Step 2: Run** `uv run pytest tests/mcp/test_agent_read_tools.py -q`. Expected: FAIL. **Step 3: Implement** (inputs as Pydantic models with `Identifier` and `Strict`). **Step 4: Run** the suite, pyright, ruff. **Commit** `feat(mcp): add the agent read tools (BOOT-027)`.

### Task 10: Agent write tools

**Files:** modify `features/mcp/agent_tools.py`; create `tests/mcp/test_agent_write_tools.py`.

**Interfaces — Produces** (each calls the use case with `current_actor` and returns `TaskResponse`; names are fixed):

| Tool | Inputs | Use case |
|---|---|---|
| `start_task` | `task_id` | `move_task(to=in_progress)` |
| `release_task` | `task_id`, `reason` | `unassign_task` |
| `comment_task` | `task_id`, `text` | `comment` |
| `update_task` | `task_id`, any of `title`, `description`, `priority`, `labels`, `delivery_summary`, `working_notes` | `update_fields` |
| `attach_evidence` | `task_id`, `criterion_id`, `kind`, `content` | `attach_evidence` |
| `submit_for_review` | `task_id`, `summary` | `update_fields(delivery_summary)` then `move_task(to=in_review)` |
| `propose_task` | the `CreateTaskRequest` fields of REST | `create_task` |
| `request_cancellation` | `task_id`, `reason` | `request_cancellation` |
| `add_subtask`, `move_subtask` | `task_id`, subtask fields | `add_subtask`, `move_subtask` |

- [ ] **Step 1: Write the failing tests:** a full agent life (assigned by the owner through `TaskService`, start, evidence, submit, owner approves) with the event log verified and every event attributed to the agent; each `Rejected` path of the table (start a task not assigned: `gate_failed` with its gates; submit without evidence; comment on a task it cannot see) surfaces readable; an agent cannot approve, cancel or delete (no such tool, and `tools/list` proves it); NUL, lone surrogate and 10 MB text are tool errors with nothing written; `submit_for_review` leaves the summary written when the move is refused (documented, tested). **Step 2: Run** `uv run pytest tests/mcp -q`. Expected: FAIL. **Step 3: Implement.** **Step 4: Run** the suite, pyright, ruff. **Commit** `feat(mcp): add the agent write tools (BOOT-027)`.

### Task 11: Close PR B

**Files:** `.mcp.json`, `CLAUDE.md` (connect recipe), `docs/STATUS.md`, `docs/bootstrap-tasks.md`.

- [ ] **Step 1:** `.mcp.json` with the shape of ADR-0005 and URL `http://127.0.0.1:8000/mcp`; the recipe: issue a token, export `KAIROS_TOKEN`, `claude mcp list` as the health check. **Step 2: Run** `python tools/check.py`. Expected: `check: OK`.
- [ ] **Step 3: Verify for real** (`docker compose -p boot027 up -d --build --wait`, a throwaway owner and agent): `claude mcp list` shows `kairos` connected; **one** `claude -p` call on the cheapest model calls `get_context`. Record the output; an `Authorization` failure or a missing-variable warning is a finding, not a pass. Stop the project (never `-v`).
- [ ] **Step 4: Independent review**, fixes test-first; rewrite `docs/STATUS.md`; push; open PR B. The owner merges.

---

# PR C: the orchestrator tools and the harness

### Task 12: The spike

**Files:** create `docs/adr/0008-subagent-identity.md`, `tools/tests/fixtures/hook_*.json`. A throwaway agent file and settings stay untracked in the main checkout (`D:\FuckEstudios\Idiomas\Kairos`, already trusted) and are deleted afterwards; `~/.claude.json` is never edited. If a run shows the folder is untrusted, stop and ask the owner to accept the dialog once.

- [ ] **Step 1:** write the scratch files and a hook that appends its stdin to a scratch log; start Kairos with two agents and tokens (an orchestrator `o1`, a worker `a1`, and an `o1` token with `--via reviewer`).
- [ ] **Step 2: Run 1** (a subagent that calls a Kairos tool and checks, without printing it, whether `KAIROS_TOKEN` is set in its Bash): record the hook input (`agent_id`, `agent_type`), whether project hooks run inside the subagent, and the effect of `CLAUDE_CODE_SUBPROCESS_ENV_SCRUB`. **Run 2:** an agent file in the trusted folder with an inline `kairos_reviewer` server and its own token: does `whoami`-style `get_context` show the `via` identity on the server? **Run 3:** does `claude --agent orchestrator` restrict spawnable subagent types? Runs 4 and 5 are reserve.
- [ ] **Step 3:** save the recorded hook inputs as fixtures (token values removed); write ADR-0008: what was observed, what was not, the opt-in recipe if run 2 passed, the stated fallback of design §7.3 if it did not. **Commit** `docs: record the subagent identity spike (BOOT-028)`.

### Task 13: Orchestrator read tools

**Files:** create `features/mcp/orchestrator_tools.py`, `tests/mcp/test_orchestrator_read_tools.py`.

**Interfaces — Produces:** `orchestrator_list_tasks(status, assignee)`, `orchestrator_list_agents()`, `orchestrator_list_projects()`, `orchestrator_list_proposals()` through `TaskQueries`, `RegistryQueries` and `RegistryService.pending_project_proposals`.

- [ ] **Step 1: Write the failing tests:** the orchestrator session sees every task, profile and project and no token field; an orchestrator token **with `via`** reads what its session reads; an **agent** token calling each read gets only what that agent may see, never more; `tools/list` hides them from agents. **Step 2: Run** `uv run pytest tests/mcp/test_orchestrator_read_tools.py -q`. Expected: FAIL. **Step 3: Implement. Step 4: Run** the suite, pyright, ruff. **Commit** `feat(mcp): add the orchestrator read tools (BOOT-028)`.

### Task 14: Orchestrator write tools

**Files:** modify `features/mcp/orchestrator_tools.py`; create `tests/mcp/test_orchestrator_write_tools.py`.

**Interfaces — Produces** (names fixed):

| Tool | Inputs | Use case |
|---|---|---|
| `orchestrator_assign_task`, `orchestrator_unassign_task` | `task_id`, `agent_id` / `reason` | `assign_task`, `unassign_task` |
| `orchestrator_triage_task` | `task_id`, `to`, `reason` | `move_task` |
| `orchestrator_add_dependency`, `orchestrator_remove_dependency` | `task_id`, `blocker_id` | `add_dependency`, `remove_dependency` |
| `orchestrator_create_epic` | `id`, `project_id`, `title` | `create_epic` |
| `orchestrator_propose_project` | `id`, `title`, `area`, `summary`, `files` | `propose_open_project` |
| `orchestrator_propose_project_status` | `project_id`, `status`, `summary`, `files` | `propose_project_status` |
| `orchestrator_register_agent` | the `RegisterAgentRequest` fields of REST | `register_agent` |

- [ ] **Step 1: Write the failing tests:** the orchestrator session performs each inside its scope and is refused outside it (`out_of_scope`); an orchestrator token **with `via`** is refused every write with `not_permitted` and nothing is written; an **agent** token is refused every write; an orchestrator cannot approve, cancel, delete or resolve a proposal (no such tool); a proposal made over MCP appears in `GET /api/proposals` and the owner resolves it over REST; proposals by the session carry no `via`. **Step 2: Run** `uv run pytest tests/mcp -q`. Expected: FAIL. **Step 3: Implement. Step 4: Run** the suite, pyright, ruff. Mutation check: make one tool ignore `effective_kind` and see a test fail. **Commit** `feat(mcp): add the orchestrator write tools (BOOT-028)`.

### Task 15: The hook (layer A)

**Files:** create `tools/hooks/guard_orchestrator.py`, `tools/tests/test_guard_orchestrator.py`; modify `.claude/settings.json`.

**Interfaces — Produces:** `decide(payload: dict[str, object]) -> str | None` (the deny reason, or `None`) and a `main()` that reads the hook JSON on stdin, prints the reason to stderr and exits `2` like `guard_bash.py`, `0` on anything else including unreadable input. It denies when `agent_id` is present and the tool name matches `mcp__kairos(_\w+)?__orchestrator_`, or when the tool is Bash and the command names `KAIROS_TOKEN` (or any `KAIROS_TOKEN_*`) or `/mcp`. Wired as a `PreToolUse` hook with matcher `mcp__kairos.*|Bash`.

- [ ] **Step 1: Write the failing tests** over the recorded fixtures of Task 12 and hand-written cases: a subagent calling `orchestrator_assign_task` is denied, the session itself (no `agent_id`) is allowed, a subagent's `echo $KAIROS_TOKEN` and `curl 127.0.0.1:8000/mcp` are denied, ordinary Bash passes, unreadable input exits `0`. **Step 2: Run** `uv run --project backend pytest tools/tests/test_guard_orchestrator.py -q` from the repo root. Expected: FAIL. **Step 3: Implement. Step 4: Run** the same file and `python tools/check.py`. **Commit** `feat(hooks): keep subagents off the orchestrator tools (BOOT-028)`.

### Task 16: Subagent definitions (layer B)

**Files:** modify `.claude/agents/{orchestrator,backend,frontend,bugs,reviewer}.md`, `tools/tests/test_claude_config.py`.

- [ ] **Step 1: Write the failing structural tests:** every agent file except the orchestrator lists `mcp__kairos__orchestrator_*` in `disallowedTools` (or the syntax Task 12 proved); the orchestrator definition names the subagent types it may spawn (the proven syntax); **no** agent file contains `mcpServers` or a token variable (the design's call). **Step 2: Run** `uv run --project backend pytest tools/tests/test_claude_config.py -q`. Expected: FAIL. **Step 3: Edit** the definitions: the orchestrator's text points at the `orchestrator_*` tools it may use; subagents get the deny list. **Step 4: Run** the file and `python tools/check.py`. **Commit** `chore(claude): restrict subagents from the orchestrator tools (BOOT-028)`.

### Task 17: Close PR C

**Files:** `CLAUDE.md`, `docs/STATUS.md`, `docs/bootstrap-tasks.md`, `docs/ROADMAP.md`.

- [ ] **Step 1: Run** `python tools/check.py`. Expected: `check: OK`. **Step 2: Verify in Docker** (`docker compose -p boot028 up -d --build --wait`): with a real SDK client, an agent token cannot assign, an orchestrator token with `via` cannot create an epic, the session's token can; `history` prints `OK`. Stop (never `-v`).
- [ ] **Step 3: Independent review**, fixes test-first. **Step 4:** rewrite `docs/STATUS.md` (slice 4 done; the open risks as the spike left them; next: slice 5), push, open PR C. The owner merges.
