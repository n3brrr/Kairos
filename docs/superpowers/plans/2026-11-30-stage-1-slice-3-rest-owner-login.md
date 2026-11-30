# Stage 1, Slice 3: REST and Owner Login Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (native is the owner's default) or superpowers:subagent-driven-development to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The owner logs in with a password and, through a minimal `/api` surface, lists, creates and moves tasks and decides what agents ask for. Everything outside a two-route allow-list refuses an anonymous caller by default.

**Architecture:** Authentication rules (lock schedule, session lifetime, password length) are pure functions in `domain/auth.py`; `features/auth/` holds the repository, `AuthService` (one transaction per operation, events in the hash-chained log) and the HTTP layer; a single app-wide dependency `guard` makes every `/api` route private unless it is on an explicit allow-list, and enforces CSRF and `Origin` on unsafe methods. PR B adds the routes as thin translations of the existing use cases, with one pure table from rejection codes to HTTP statuses.

**Tech Stack:** Python 3.13, FastAPI, Pydantic v2, SQLAlchemy 2 Core, Alembic, `argon2-cffi` (new), pytest, Hypothesis.

**Spec:** [`../specs/2026-11-30-stage-1-slice-3-rest-owner-login-design.md`](../specs/2026-11-30-stage-1-slice-3-rest-owner-login-design.md), the owner-approved design (PR #23); also `2026-11-26-kairos-design.md` §7 and §9.

## Global Constraints

- Two pull requests, in order: **A** Tasks 1 to 6 (branch `feat/BOOT-021-owner-login`), **B** Tasks 7 to 10 (branch `feat/BOOT-022-rest-api`, from `main` after A is merged). One purpose each.
- Session cookie `kairos_session`: `HttpOnly`, `SameSite=Strict`, `Path=/`, `Secure` only when `KAIROS_COOKIE_SECURE` is true. Session id and CSRF token are 256-bit random values; the database stores only their SHA-256 hashes.
- Lock schedule: 5 failures lock for 1 minute, then 2, 4, 8, and 15 minutes from the ninth failure on; a success resets. While locked, login answers `429` with `Retry-After` and **does not verify the password**. Session lifetime: 12 h idle, 7 days absolute. Minimum password length 12.
- Anonymous allow-list, exactly: `GET /api/health`, `POST /api/session`; non-`/api` paths (the SPA) are untouched. `/docs` and `/redoc` off; `/openapi.json` private.
- Unsafe methods (`POST`, `PUT`, `PATCH`, `DELETE`) under `/api` need `X-CSRF-Token` and an allowed `Origin`; login needs the `Origin` only. Failure `403`. Allowed origins default `["http://localhost:8000", "http://127.0.0.1:8000"]`, settable with `KAIROS_ALLOWED_ORIGINS`.
- Every `/api` response carries `Cache-Control: no-store`. REST acts only as `Actor(ActorKind.OWNER, "owner")`.
- Never edit migrations `0001` or `0002`; the new one is `0003`. Commands that exist only; `uv add --project backend argon2-cffi` is the one new dependency. English everywhere; commits end with the `Co-Authored-By` line; `python tools/check.py` passes before each PR.

## Review Focus

1. An anonymous request, a request without the CSRF header, with a wrong one, or with a foreign `Origin` (`null`, `http://localhost:8000.evil.com`, a missing header) to every unsafe route: `401` or `403`, no row written, no event appended.
2. Brute force: with the account locked the correct password is still refused, no `owner_logged_in` event is written, and the lock survives an engine restart; two failures racing each other both count.
3. Sessions: a cookie sent with the login request is ignored (fresh id), an idle or over-age session is refused and its row is gone, `set-password` and logout end sessions, and a deleted session cannot be revived.
4. Secrets: the password, the session id and the CSRF token never appear in an event, a log line, an error body or a response other than the intended `csrf_token`.
5. Client-supplied text at the edges: a blank id, a NUL byte, a lone surrogate or an id that already exists answers `422` or `409`, never `500`.
6. A route added without thinking about auth is private by default: a test registers a throwaway route and expects `401`.

---

## File Structure

- `backend/src/kairos/domain/auth.py` (new, pure), `domain/events.py` and `domain/decision.py` (new members).
- `backend/src/kairos/adapters/db/schema.py`, `migrations/versions/0003_owner_and_sessions.py`.
- `backend/src/kairos/features/auth/`: `repository.py`, `service.py`, `hasher.py`, `guard.py`, `api.py`.
- `backend/src/kairos/features/owner/`: `cli.py`, `__main__.py` (the local command).
- `backend/src/kairos/config.py` (`allowed_origins`, `cookie_secure`), `main.py` (wiring), `features/tasks/unit_of_work.py` (adds `auth`).
- PR B: `backend/src/kairos/adapters/http/errors.py`, `edges.py`; `features/registry/queries.py`; `features/tasks/api.py`, `approvals/api.py`, `registry/api.py`; `frontend/src/api/schema.d.ts` (generated only).
- Tests under `backend/tests/domain/`, `tests/auth/` (new package with its own `conftest.py`), `tests/http/` (PR B). Docs: `CLAUDE.md` (command table), `docs/STATUS.md`, `docs/bootstrap-tasks.md`.

---

# PR A: the owner can log in

### Task 1: Migration and events

**Files:** create `migrations/versions/0003_owner_and_sessions.py`; modify `schema.py`, `domain/events.py`, `tests/db/test_migrations.py`, `tests/db/test_schema.py`, `tests/test_app_database.py` (head `0003`).

**Interfaces — Produces:** table `owner(id TEXT PK CHECK (id = 'owner'), password_hash TEXT NOT NULL, created_at TEXT NOT NULL, password_changed_at TEXT NOT NULL, failed_attempts INTEGER NOT NULL DEFAULT 0 CHECK (failed_attempts >= 0), locked_until TEXT)`; table `sessions(id_hash TEXT PK, csrf_hash TEXT NOT NULL, created_at TEXT NOT NULL, last_seen_at TEXT NOT NULL)` (the absolute limit is derived from `created_at`, so there is no `expires_at` column); `EventType` members `OWNER_CREATED = "owner_created"`, `OWNER_PASSWORD_CHANGED`, `OWNER_LOGGED_IN`, `OWNER_LOGGED_OUT`, `LOGIN_LOCKED` (snake_case values).

- [ ] **Step 1: Write the failing tests:** `owner` and `sessions` in `EXPECTED_TABLES`; head `0003`; a second owner row (`id = 'x'`) is refused; a negative `failed_attempts` is refused; the downgrade to `0002` drops both tables.
- [ ] **Step 2: Run** `uv run pytest tests/db tests/test_app_database.py -q` from `backend/`. Expected: FAIL.
- [ ] **Step 3: Implement** the tables in `schema.py` and the hand-written migration (`down_revision = "0002"`), and the five `EventType` members.
- [ ] **Step 4: Run** the same tests plus `uv run pyright` and `uv run ruff check --config pyproject.toml . ../tools`. Expected: pass. **Commit** `feat(db): add the owner and sessions tables (BOOT-021)`.

### Task 2: Authentication rules (pure)

**Files:** create `domain/auth.py`, `tests/domain/test_auth.py`; modify `domain/decision.py` (`RejectionCode.WEAK_PASSWORD`).

**Interfaces — Produces** (constants and pure functions, no I/O; `domain/` stays stdlib-only):
- `LOCK_AFTER = 5`, `MIN_PASSWORD_LENGTH = 12`, `IDLE_LIMIT = timedelta(hours=12)`, `ABSOLUTE_LIMIT = timedelta(days=7)`, `MAX_LOCK = timedelta(minutes=15)`.
- `lock_for(failures: int) -> timedelta | None`: `None` below 5; 1, 2, 4, 8 minutes for 5 to 8; 15 minutes from 9.
- `retry_after(now: datetime, locked_until: datetime | None) -> int | None`: whole seconds left (at least 1), `None` when not locked.
- `after_failure(now: datetime, failed_attempts: int) -> tuple[int, datetime | None]`: the new counter and the new `locked_until`.
- `session_live(now: datetime, created_at: datetime, last_seen_at: datetime) -> bool`: true while within both limits.
- `should_touch(now: datetime, last_seen_at: datetime) -> bool`: true when at least 60 seconds passed.
- `check_new_password(password: str) -> Rejected | None`: `WEAK_PASSWORD` under 12 characters; blank-only text also `WEAK_PASSWORD`.

- [ ] **Step 1: Write the failing tests:** a table over failures 0 to 12 for `lock_for` (including the cap), boundaries of `retry_after` (exactly at `locked_until` is `None`), `session_live` at 11 h 59 m idle and 12 h 01 m idle, at 6 d 23 h and 7 d 01 h absolute (an active user still dies at day 7), `should_touch` at 59 and 60 seconds, and passwords of length 11, 12 and whitespace only. A Hypothesis property: the lock never decreases as failures grow and never exceeds 15 minutes.
- [ ] **Step 2: Run** `uv run pytest tests/domain/test_auth.py -q`. Expected: FAIL, module missing. **Step 3: Implement** `auth.py` and the rejection code. **Step 4: Run** `uv run pytest -q`, pyright, ruff. Expected: clean; `test_domain_purity` passes. **Commit** `feat(domain): add the authentication rules (BOOT-021)`.

### Task 3: Repository, hasher and `AuthService`

**Files:** create `features/auth/repository.py`, `hasher.py`, `service.py`, `tests/auth/conftest.py`, `tests/auth/test_auth_service.py`; modify `features/tasks/unit_of_work.py` (exposes `auth: AuthRepository`), `pyproject.toml` and `uv.lock` (`argon2-cffi`).

**Interfaces — Produces:**
- `PasswordHasher` wrapper in `hasher.py`: `hash(password: str) -> str`, `verify(stored: str, password: str) -> bool` (never raises on a wrong password), `needs_rehash(stored: str) -> bool`, `dummy_verify() -> None` (burns the same work against a fixed hash); constructor takes the argon2 parameters; production uses the library defaults.
- `AuthRepository(conn)`: `get_owner() -> OwnerRow | None` (`password_hash`, `failed_attempts`, `locked_until`, `password_changed_at`), `insert_owner`, `set_password(hash, at)`, `record_failure(failed_attempts, locked_until)`, `reset_failures()`, `add_session(id_hash, csrf_hash, at)`, `get_session(id_hash) -> SessionRow | None`, `touch_session(id_hash, at)`, `delete_session(id_hash)`, `delete_all_sessions()`, `delete_dead_sessions(now)`.
- `AuthService(engine, clock, new_id, hasher, token_bytes)`; `token_bytes: Callable[[], str]` returns a fresh 256-bit URL-safe token (injectable for tests).
  - `create_owner(password) -> Created | Rejected` (`ALREADY_EXISTS` if one exists; `WEAK_PASSWORD`); event `OWNER_CREATED`.
  - `set_password(password) -> Created | Rejected` (`NOT_FOUND` with no owner): deletes every session; event `OWNER_PASSWORD_CHANGED`.
  - `login(password) -> LoggedIn | LoginRefused` where `LoggedIn(session_token, csrf_token, expires_at)` and `LoginRefused(kind: Literal["invalid", "locked"], retry_after: int | None)`. Order: refuse with `locked` first (no hashing, no writes); then verify (or `dummy_verify` when no owner); a wrong password runs `after_failure` and, when the lock begins, appends `LOGIN_LOCKED` (actor `SYSTEM` `auth`) once; a right one resets the counter, rehashes if `needs_rehash`, deletes dead sessions, creates a session and appends `OWNER_LOGGED_IN`.
  - `authenticate(session_token) -> Session | None` with `Session(id_hash, csrf_hash, created_at, expires_at)`: hashes the token, drops and returns `None` for a dead session, refreshes `last_seen_at` only when `should_touch`.
  - `rotate_csrf(session: Session) -> str`: stores the hash of a new token and returns the raw token.
  - `csrf_ok(session: Session, csrf_token: str) -> bool` (hash comparison with `hmac.compare_digest`); `logout(session) -> None` (event `OWNER_LOGGED_OUT`).

- [ ] **Step 1: Write the failing tests** with a fake clock, a cheap real hasher (`time_cost=1, memory_cost=8, parallelism=1`) and counting `token_bytes`: the Review Focus 2 and 3 cases (lock schedule over a script of failures; a correct password while locked is refused and writes nothing; the lock survives a new engine on the same file; the lock ends exactly at `locked_until`; two threads failing at once count twice; idle and absolute expiry; fresh id on every login; `set_password` and `logout` delete sessions; `last_seen_at` is touched at most once a minute; `rotate_csrf` makes the previous token stop working); `create_owner` twice and a short password; wrong password and no owner both give `invalid` and both call the hasher once; the stored hash is not the password and the database holds no raw token; every event is in the chain and `verify_chain` is ok; no event payload contains the password or a token.
- [ ] **Step 2: Run** `uv run pytest tests/auth -q`. Expected: FAIL. **Step 3: Implement** the repository, hasher and service in the existing `UnitOfWork` style (`_finish`-like helper; `Rejected` rolls back). **Step 4: Run** `uv run pytest -q`, pyright, ruff. Expected: clean. **Commit** `feat(auth): add the owner account, sessions and attempt limiting (BOOT-021)`.

### Task 4: The local command

**Files:** create `features/owner/__init__.py`, `cli.py`, `__main__.py`, `tests/auth/test_owner_cli.py`.

**Interfaces — Produces:** `main(argv: Sequence[str] | None = None, *, prompt: Callable[[str], str] = getpass.getpass, data_dir: Path | None = None) -> int` with subcommands `create` and `set-password`, and `--data-dir` (default `KAIROS_DATA_DIR`, as the `history` command does). It asks twice, refuses when the two differ or the password is short, never prints the password, builds the engine with `make_engine`, runs `upgrade`, and exits `0` ok, `1` refused (owner exists, no owner for `set-password`, weak password, mismatch), `2` no database folder.

- [ ] **Step 1: Write the failing tests** through `main(...)` with an injected `prompt` and `tmp_path`: create then create again (`1`), set-password with no owner (`1`), mismatch, short password, success (`0`, then `login` works), `set-password` ends an open session, the output never contains the password.
- [ ] **Step 2: Run** `uv run pytest tests/auth/test_owner_cli.py -q`. Expected: FAIL. **Step 3: Implement.** **Step 4: Run** the suite, pyright, ruff. **Commit** `feat(owner): add the local command that creates the owner (BOOT-021)`.

### Task 5: The default-deny HTTP layer

**Files:** create `features/auth/guard.py`, `features/auth/api.py`, `tests/auth/test_session_api.py`, `tests/auth/test_guard.py`; modify `config.py`, `main.py`.

**Interfaces — Produces:**
- `Settings.allowed_origins: list[str]`, `Settings.cookie_secure: bool = False`.
- `guard(request: Request) -> None`, installed as an **app-wide dependency** (`FastAPI(dependencies=[Depends(guard)])`): for a route whose path starts with `/api`, if `(method, path)` is not in `PUBLIC_ROUTES = {("GET", "/api/health"), ("POST", "/api/session")}`, it authenticates the cookie (`401` if missing, unknown or dead; the cookie is cleared), and for unsafe methods checks `Origin` then `X-CSRF-Token` (`403`). For `POST /api/session` it only checks `Origin`. It stores the `Session` in `request.state.session`. Non-`/api` routes are untouched.
- `owner_actor() -> Actor` dependency returning `Actor(ActorKind.OWNER, "owner")`; a `no-store` middleware for `/api`.
- Routes (`api.py`, prefix `/api`): `POST /api/session {password}` → `200 {csrf_token, expires_at}` plus the cookie, `401 {code: "invalid_credentials"}`, `429 {code: "locked"}` with `Retry-After`; `GET /api/session` → `200 {csrf_token, expires_at}` with a **fresh** CSRF token (the old one is replaced; only hashes are stored, so the page can recover a token after a reload without a new login) or `401`. `DELETE /api/session` → `204` and clears the cookie.
- `create_app` builds `AuthService`, turns `/docs` and `/redoc` off, and keeps `/openapi.json` behind the guard.

- [ ] **Step 1: Write the failing tests** (Review Focus 1, 3 and 6): the **route walk**: every route in `app.routes` under `/api` outside `PUBLIC_ROUTES` answers `401` to an anonymous caller, and a throwaway route added in the test is private too; login sets the cookie with the exact flags and `no-store`; cookie sent with a login request is ignored; foreign, `null`, prefix-trick and missing `Origin` on login and on a throwaway unsafe route; missing and wrong `X-CSRF-Token` give `403` and write nothing; `GET /openapi.json` anonymous `401`, `/docs` and `/redoc` `404`; `429` carries `Retry-After` and a correct password during the lock is refused; `Secure` appears when `cookie_secure` is true.
- [ ] **Step 2: Run** `uv run pytest tests/auth tests/test_app_security.py -q`. Expected: FAIL. **Step 3: Implement** the guard and routes; wire `main.py` (a test config with a cheap hasher through an app-factory argument or `app.state` override). **Step 4: Run** the suite, pyright, ruff. **Mutation checks by hand:** drop the CSRF comparison, drop the lock check in `login`, remove a path from `PUBLIC_ROUTES` handling, compare hashes with `==` on the wrong value: each must fail a test. **Commit** `feat(auth): add the session routes and the default-deny guard (BOOT-021)`.

### Task 6: Close PR A

**Files:** modify `CLAUDE.md` (command table row for `python -m kairos.features.owner create|set-password`, run from `backend/`; and the "Code status" paragraph), `docs/STATUS.md` (use the `update-status` skill), `docs/bootstrap-tasks.md`.

- [ ] **Step 1: Run** `python tools/check.py`. Expected: `check: OK`.
- [ ] **Step 2: Verify in Docker:** `docker compose up -d --build --wait`; `docker compose exec kairos python -m kairos.features.owner create` (type the password twice yourself; do not put it in a command line); log in with `curl` from Git Bash with `MSYS_NO_PATHCONV=1` and a cookie jar (`POST /api/session` with the right `Origin`), then `docker compose exec kairos python -m kairos.features.history`. Expected: login `200`, the chain verifies, an anonymous `GET /openapi.json` is `401`. `docker compose down` (never `-v`).
- [ ] **Step 3: Independent review** of the whole branch (`reviewer` agent) with the Review Focus above; fix every Critical and Important finding test-first; ledger the rest.
- [ ] **Step 4:** push `feat/BOOT-021-owner-login`, open PR A (What changed / Why / How it was tested). The owner merges.

---

# PR B: the minimal REST surface

### Task 7: Error table and edge validation

**Files:** create `adapters/http/errors.py`, `adapters/http/edges.py`, `tests/http/test_errors.py`, `tests/http/test_edges.py`.

**Interfaces — Produces:**
- `status_for(code: RejectionCode) -> int`: `not_permitted` and `out_of_scope` 403; `not_found` 404; `empty_text`, `field_not_allowed`, `reason_required`, `weak_password`, `unknown_criterion`, `unknown_subtask`, `unknown_dependency` 422; `already_exists`, `duplicate_request`, `request_not_pending`, `wrong_status`, `already_assigned`, `queue_full`, `gate_failed`, `invalid_transition`, `dependency_cycle`, `not_assigned`, `duplicate_subtask` 409.
- `class Problem(BaseModel)`: `code: str`, `message: str`, `gates: list[GateProblem]`; `problem_response(rejected: Rejected) -> JSONResponse`.
- `clean_text(value: str) -> str`: strips, refuses NUL and lone surrogates; `CleanText` and `Identifier` (non-blank, at most 128 characters, no whitespace inside) as Pydantic `Annotated` types for the DTOs.

- [ ] **Step 1: Write the failing tests:** a test that fails when any `RejectionCode` is missing from `status_for` (parametrized over the enum); the gate list in a `Problem` body; `clean_text` over blank, NUL, a lone surrogate (`"\ud800"`), an emoji (accepted) and surrounding spaces; `Identifier` over spaces, 129 characters and `"t 1"`.
- [ ] **Step 2: Run** `uv run pytest tests/http -q`. Expected: FAIL. **Step 3: Implement.** **Step 4: Run** the suite, pyright, ruff. **Commit** `feat(http): add the rejection table and edge validation (BOOT-022)`.

### Task 8: Registry read queries

**Files:** create `features/registry/queries.py`, `tests/tasks/test_registry_queries.py`; modify `main.py` (`app.state.registry_queries`).

**Interfaces — Produces:** `RegistryQueries(engine)` with `list_projects(actor: Actor) -> list[Project]` and `list_agents(actor: Actor) -> list[AgentProfile]`: the owner and the plain orchestrator see all; an agent sees its own profile and the projects it may work on; the system sees none. No secret exists in a profile.

- [ ] **Step 1: Write the failing tests** over actor kinds with the seeded `Env`. **Step 2: Run** `uv run pytest tests/tasks/test_registry_queries.py -q`. Expected: FAIL. **Step 3: Implement** (plain read connection, like `TaskQueries`). **Step 4: Run** the suite. **Commit** `feat(registry): add the project and agent read queries (BOOT-022)`.

### Task 9: The routes

**Files:** create `features/tasks/api.py`, `features/approvals/api.py`, `features/registry/api.py`, `tests/http/conftest.py` (a logged-in client fixture that returns the CSRF token and a helper `post(client, path, json)` adding the right headers), `tests/http/test_tasks_api.py`, `test_approvals_api.py`, `test_registry_api.py`; modify `main.py`.

**Interfaces — Produces** (every route depends on `owner_actor`; request and response models are Pydantic classes with `CleanText` and `Identifier`; a `Rejected` becomes `problem_response`):
- `GET /api/tasks?status=&assignee=`, `GET /api/tasks/{id}`, `GET /api/tasks/{id}/history`, `POST /api/tasks` (`id` optional; the server uses `uuid_ids` when absent), `POST /api/tasks/{id}/move {to, reason?, override_reason?}`.
- `GET /api/approvals`, `POST /api/approvals/{task_id}/resolve {approve, note?}`.
- `GET /api/proposals`, `POST /api/proposals/{id}/resolve {approve, note?}`.
- `GET /api/projects`, `POST /api/projects {id, title, area}`, `POST /api/projects/{id}/status {status}`, `POST /api/epics {id, project_id, title}`, `GET /api/agents`, `POST /api/agents {id, kind, allowed_task_types, allowed_project_ids, queue_limit}`.
- Response models carry no hash, token or password field.

- [ ] **Step 1: Write the failing tests** through the logged-in client: a full lifecycle (create project and task, move through the statuses, an agent-less approval path, resolve a delivery) with the event log verified; each `Rejected` path of the table shows its status and body (an unknown id `404`, a gate failure `409` with the gates listed, a duplicate id `409`); Review Focus 5 (blank id, NUL, lone surrogate, an id that exists: never `500`); the CSRF and anonymous walk still green with the new routes; a client-supplied `via` or `actor` field is ignored or refused (`422`), never trusted; the proposals route resolves a proposal made through `RegistryService`.
- [ ] **Step 2: Run** `uv run pytest tests/http -q`. Expected: FAIL. **Step 3: Implement** the routers with sync endpoints (`def`, the services are blocking SQLite) and register them in `create_app`. **Step 4: Run** the suite, pyright, ruff. **Commit** `feat(api): add the minimal REST surface (BOOT-022)`.

### Task 10: Close PR B

**Files:** `frontend/src/api/schema.d.ts` (generated), `docs/STATUS.md`, `docs/bootstrap-tasks.md`, `docs/ROADMAP.md` if slice 3 is named there.

- [ ] **Step 1: Regenerate** `uv run --project backend python tools/gen_api_types.py` from the repo root; commit only the generated file. **Step 2: Run** `python tools/check.py`. Expected: `check: OK` (the drift check included).
- [ ] **Step 3: Verify in Docker** as in Task 6: log in, `GET /api/tasks` with the cookie, `POST /api/tasks` with and without the CSRF header (`200` and `403`), `docker compose exec kairos python -m kairos.features.history` prints `OK`.
- [ ] **Step 4: Independent review** of the whole branch; fix Critical and Important test-first. **Step 5:** rewrite `docs/STATUS.md` (slice 3 done; slice 4 first task is the subagent-identity spike of the design §7), push, open PR B. The owner merges.

---

## Amendments made while building PR A (2026-11-30, after its independent review)

- **Task 1:** `sessions` has no `csrf_hash` and no `expires_at`: the CSRF token is derived from the session id (`sha256("kairos-csrf:" + session_token)`), so it is stable and nothing is stored. `GET /api/session` returns the same token every time and is a plain read; `AuthService.rotate_csrf` does not exist.
- **Task 2:** a maximum password length of 1024 (`MAX_PASSWORD_LENGTH`) joins the minimum of 12.
- **Task 3:** `AuthService.login` rehashes before taking the write lock; the dummy hash is made when the hasher is built; `Session.csrf_token` replaces `csrf_hash`; `owner_exists()` was added for the local command. Two race tests use a barrier and a locking hasher so they fail when the counter or the lock is not re-read inside the transaction.
- **Task 4:** the data folder is chosen with `--data-dir`; the command prints the database path and refuses cleanly on EOF or Ctrl-C.
- **Task 5:** the guard reads `scope["path"]` (the requested path), not the route's own path, because a router included with a prefix would otherwise pass as public. The schema is served at `/api/openapi.json`. A 422 uses a handler that drops `input`. `GET /api/session` is a plain read. For PR B: every router must be included with `app.include_router`; a raw route or a mount under `/api` fails `test_no_route_under_api_escapes_the_dependency`.
- **Task 6:** `CLAUDE.md` documents the command, that `set-password` clears a lock, and `KAIROS_ALLOWED_ORIGINS` for `pnpm dev`; the API types are regenerated in PR A, because the session routes change the schema.
