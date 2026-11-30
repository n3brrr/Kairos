# Stage 1, slice 3: REST and owner login (design)

**Date:** 2026-11-30 · **Status:** approved (PR #23); amended while building PR A, see the notes marked *(amended)* · **Parent:** [`2026-11-26-stage-1-decomposition-design.md`](2026-11-26-stage-1-decomposition-design.md), [`2026-11-26-kairos-design.md`](2026-11-26-kairos-design.md) §7 and §9.

## 1. Intent and why

The owner needs a door of their own into the use cases that slice 2 built: log in with a password, then list tasks, create and move them, decide what agents ask for, and manage the registry. The minimal UI (slice 5) and the dogfood import (slice 6) both stand on it. Agents never come through here: they use MCP (slice 4), so every REST call acts as `Actor(OWNER)`.

The owner's words (2026-11-30): "go with the minimum and test everything little by little". This slice is therefore the smallest REST surface that the minimal UI and the import need, with the authentication done properly, because every later door copies it.

## 2. Goals, non-goals, anti-goals

**Goals**
- One owner account with an argon2id password, created by a one-time local command.
- A server-side session in an `HttpOnly`, `SameSite=Strict` cookie, CSRF protection and attempt limiting (design §9).
- `/api/*` routes over the existing use cases and queries, with Pydantic contracts, so the TypeScript types are generated from OpenAPI (golden rule 4).
- Every domain `Rejected` answered with a stable HTTP status and a body the UI can show.
- Every route except an explicit allow-list refuses an anonymous caller, proven by a test that walks the route table.

**Non-goals** (later or never)
- The UI, MCP, agent tokens, SSE, passkeys, several owners, password reset by email, "remember me", HTTPS, CORS (the UI is same-origin; the dev server proxies `/api`).
- Routes nobody needs yet (see §5): they are thin and are added when the UI asks.

**Anti-goals** (a failure even if it technically works)
- A route that skips authentication or CSRF by accident.
- A permission rule written in a route instead of `domain/` (golden rule 1).
- The password, a session id or a CSRF token in a log, an event or an error body.
- A login that tells an attacker whether the account exists, or that can be brute-forced faster by hammering during a lock.

## 3. Constraints

- Golden rules 1, 2, 3, 4, 6 apply. The port stays on `127.0.0.1`; `Host` validation already exists and `Origin` validation is added here.
- SQLite in the named volume; migrations only add (`0003`), `0001` and `0002` are never edited.
- Python through `uv`, `pyright` strict, `ruff`; `uv add --project backend argon2-cffi` is the only new dependency.
- Commands that exist today only (CLAUDE.md); the local command is new and is documented there when it lands.

## 4. Approaches considered

**Session storage**
- **A. Server-side sessions in SQLite, cookie holds a random id (chosen).** Revocable (logout, password change, "log out everywhere"), the id is stored only as a hash (golden rule 6), the cost is one indexed read per request.
- B. A signed, stateless cookie. No table, but it cannot be revoked before it expires, a password change cannot end sessions, and it needs a signing key to manage and rotate.
- C. Reuse a bearer token for the owner, kept in the browser. Readable by any script on the page, which defeats `HttpOnly`; design §9 asks for the cookie.

**CSRF**
- **A. A per-session token in a request header, plus an `Origin` check, on top of `SameSite=Strict` (chosen).** Three independent layers; the header cannot be set by a cross-site form. *(Amended: the token is derived from the session id, not stored; see §5.4.)*
- B. `SameSite=Strict` alone. It leaves only the browser between a hostile page and the owner's data, and design §9 lists CSRF protection as its own item.

**Attempt limiting**
- **A. Persistent lock state per account, in the database (chosen).** Survives a restart; an attacker cannot reset it by crashing the container.
- B. In-memory counters. Simpler, but a restart clears them.
- C. Per IP. Useless here: the container sees only the Docker gateway address, so every caller looks the same.

## 5. The design

### 5.1 Data (migration `0003`)

- `owner(id TEXT PK CHECK id = 'owner', password_hash TEXT NOT NULL, created_at, password_changed_at, failed_attempts INTEGER NOT NULL DEFAULT 0, locked_until TEXT)`. At most one row.
- `sessions(id_hash TEXT PK, created_at TEXT, last_seen_at TEXT)`. *(Amended: no `csrf_hash` and no `expires_at` column. The absolute limit is `created_at` plus 7 days, and the CSRF token is derived, see §5.4.)* The raw session id is a 256-bit random value that exists only in the cookie.
- Authentication events go to the append-only log with new event types: `owner_created`, `owner_password_changed`, `owner_logged_in`, `owner_logged_out`, `login_locked` (actor `SYSTEM` `auth` for the lock). Individual failed attempts are **not** logged (my call: a local attacker could bloat the chain); the counter on the owner row is enough.

### 5.2 Password and the local command

- `argon2-cffi` `PasswordHasher` with its defaults (RFC 9106 low-memory profile). The builder tunes it to about 0.2 s on the owner's machine and records the numbers; hashing briefly needs about 64 MiB, which is acceptable next to the 62 MiB idle container.
- `python -m kairos.features.owner create` prompts for the password twice with no echo (`getpass`), enforces a length of 12 to 1024 characters, refuses if an owner exists, and writes `owner_created`. `set-password` does the same for an existing owner, deletes every session and writes `owner_password_changed`. Inside Docker: `docker compose exec kairos python -m kairos.features.owner create`. Exit codes follow the `history` command (`0` ok, `1` refused, `2` no database).
- No default password and no account created by the server itself.

### 5.3 Login, sessions, attempt limiting

- `POST /api/session {password}` returns `200 {csrf_token, expires_at}` and sets the cookie `kairos_session` (`HttpOnly`, `SameSite=Strict`, `Path=/`, no `Secure` because the port is plain HTTP on loopback; a setting turns it on behind TLS later).
- `GET /api/session` returns the same body for a valid session (the UI asks it on load) or `401`. `DELETE /api/session` ends it. *(Amended: the CSRF token it returns never changes for a session, so a reload or a second tab cannot invalidate another tab's token, and the request is a plain read. `expires_at` is the absolute limit; the 12-hour idle limit can end the session earlier.)*
- Every successful login creates a fresh session id on the server; a cookie sent with the login request is ignored (no session fixation). Every `/api` response carries `Cache-Control: no-store`.
- Wrong password and "no owner yet" answer the same `401` after the same work (a dummy hash verification made when the hasher is built), so the response does not reveal which. *(Known and accepted: the sixth attempt answers `429` only when an owner exists, so a caller can still tell. With one account that cannot be created over HTTP this leaks nothing useful.)*
- *(Accepted trade-off, amended)* A local process can keep the owner locked out by sending one wrong guess before each lock ends, because attempts made during a lock are neither verified nor counted. That is what makes brute force useless, and on loopback it is acceptable; `set-password` clears the lock and is the recovery.
- After 5 failures the account locks for 1 minute, doubling with each further failure up to 15 minutes; a success resets the counter. While locked, login answers `429` with `Retry-After` **without checking the password**, so guessing during the lock learns nothing. The lock writes `login_locked` once.
- A session expires after 12 hours without use or 7 days after login. `last_seen_at` is refreshed at most once a minute (reads stay reads). Expired rows are deleted at login.

### 5.4 CSRF and origin

- Every `POST`, `PUT`, `PATCH` and `DELETE` under `/api` needs the header `X-CSRF-Token` matching the session. *(Amended: the token is the SHA-256 of `"kairos-csrf:"` plus the session cookie value, recomputed on each request and compared in constant time; nothing is stored. Whoever can read the `HttpOnly` cookie already holds the session.)* and an `Origin` header whose value is an allowed origin. A missing `Origin` on an unsafe method is refused (browsers always send it). Failure is `403`.
- Allowed origins default to `http://localhost:8000` and `http://127.0.0.1:8000`. *(Amended: the list is a fixed default, and `KAIROS_ALLOWED_ORIGINS` **replaces** it, so for `pnpm dev` set it to both the defaults and `http://localhost:5173`; the Vite proxy keeps the browser's `Origin`.)*
- Login itself is exempt from the CSRF header (there is no session yet) but still needs an allowed `Origin`.

### 5.5 Who is anonymous

An explicit allow-list: `GET /api/health`, `POST /api/session`, and the static SPA files. Everything else under `/api` needs a session. `/docs` and `/redoc` are turned off; `/openapi.json` is gone and the schema is served at `/api/openapi.json`, which needs a session *(amended: a schema route made by FastAPI is a plain Starlette route that app-wide dependencies never reach)* (the type generator calls `create_app().openapi()` in process, so it is unaffected). A structural test lists every route and fails if one outside the allow-list answers an anonymous caller with anything but `401`.

### 5.6 The REST surface (the minimum)

| Route | Use case or query | Notes |
|---|---|---|
| `GET /api/tasks` | `TaskQueries.list_tasks` | filters `status`, `assignee` |
| `GET /api/tasks/{id}` | `get_task` | |
| `GET /api/tasks/{id}/history` | `task_history` | |
| `POST /api/tasks` | `create_task` | `id` optional: the server generates one when absent (my call; it also stops id probing) |
| `POST /api/tasks/{id}/move` | `move_task` | body `to`, `reason`, `override_reason` |
| `GET /api/approvals` | `pending_requests` | delivery and cancellation requests |
| `POST /api/approvals/{task_id}/resolve` | `resolve_request` | body `approve`, `note` |
| `GET /api/proposals` | `pending_project_proposals` | |
| `POST /api/proposals/{id}/resolve` | `resolve_project_proposal` | body `approve`, `note` |
| `GET /api/projects`, `POST /api/projects` | new read query, `create_project` | |
| `POST /api/projects/{id}/status` | `change_project_status` | |
| `POST /api/epics` | `create_epic` | |
| `GET /api/agents`, `POST /api/agents` | new read query, `register_agent` | profiles only, never secrets |

New read queries (`list_projects`, `list_agents`) live next to the registry service and respect the actor. Assign, comment, evidence, dependencies, subtasks and cancellation requests are **not** in this slice (the owner moves cards; the rest arrive with the UI that needs them).

### 5.7 Edges, errors and contracts

- Request and response models are Pydantic classes that mirror the domain dataclasses. Validation lives here and closes three deferred findings: ids and titles must not be blank, strings may not contain NUL or lone surrogates, priority, labels and dates are checked (domain rule: Pydantic at the edges).
- A `Rejected` becomes `{code, message, gates: [{code, message}]}` with a status from one pure table: `not_permitted` and `out_of_scope` 403, `not_found` 404, input problems (`empty_text`, `field_not_allowed`, `reason_required`, `unknown_*`) 422, state conflicts (`already_exists`, `duplicate_request`, `request_not_pending`, `wrong_status`, `already_assigned`, `queue_full`, `gate_failed`, `invalid_transition`, `dependency_cycle`, `not_assigned`, `duplicate_subtask`) 409. A test fails when a `RejectionCode` is added without a mapping.
- `tools/gen_api_types.py` regenerates `frontend/src/api/schema.d.ts`; the drift check in `check` covers it.

### 5.8 Tests

Table-driven and structural, in the style of slices 1 and 2: every route anonymous (the walk above); wrong, missing and cross-origin CSRF per unsafe route; cookie flags; the lock schedule and the no-check-while-locked rule with an injected clock; session idle and absolute expiry; password change ends sessions; the local command with an injected prompt; the error-status table exhaustive over `RejectionCode`; secrets never in a response, event or log line. Mutation checks: dropping the CSRF check, the allow-list walk, the lock, and the hash comparison each fail the suite.

## 6. Delivery

Two pull requests, in order: **A** (account, sessions, CSRF, attempt limiting, local command, the anonymous-route walk, migration `0003`) and **B** (the REST surface, error table, new read queries, generated types). Each is verified in Docker (`docker compose up -d --build --wait`; `--build` is required because `up` alone reuses an existing `kairos:dev`).

## 7. Handed to slice 4 (decided with the owner, 2026-11-30)

"Never a subagent" is advisory until the server knows who a subagent is (ADR-0005, ADR-0007). Slice 4 builds the real boundary and a harness, in three layers:

- **A. A client hook.** `tools/hooks/guard_orchestrator.py` (unit-tested like the others) denies the privileged `mcp__kairos__` tools when the hook input carries `agent_id`, and blocks a subagent's Bash from using the token or calling `/mcp`. The matcher is `mcp__kairos__.*`. Documented by Claude Code: hook input has `agent_id` and `agent_type` on subagent calls, and project settings hooks run inside subagents. Not documented: the version that introduced them; verify on the installed build first.
- **B. Subagent definitions.** The orchestrator runs as `claude --agent orchestrator`, whose definition allows spawning only the known subagent types, each with `disallowedTools` for the privileged tools.
- **C. The real boundary, on the server.** Each subagent has its own token, through an inline `mcpServers` entry in its definition (the agent-file route of ADR-0005 is still unverified), and the server derives `via` from the token: a subagent token can never run an orchestrator action, whatever the client claims. The server also cross-checks `Actor.kind` with the stored profile kind.

A and B stop mistakes and prompt injection; only C stops a determined caller running as the same operating-system user. The first task of slice 4 is a short spike: log what the hook receives on this build, verify the per-subagent token, and check whether `CLAUDE_CODE_SUBPROCESS_ENV_SCRUB` removes `KAIROS_TOKEN` from a subagent's Bash.

## 8. Left to the builder

Module layout under `features/owner/` and `features/session/`, the exact argon2 parameters, the minimum-password-length message, DTO names, how the allow-list is expressed, and the clock injection for the lock tests.

## 9. Found while building PR A (amended)

- **The guard checks the requested path, not the route's own path.** For a router included with a prefix, `scope["route"].path` lacks the prefix, so an anonymous caller could read it. The guard uses `scope["path"]`; dependencies reach only `APIRoute`s, so a raw route or a mount under `/api` would escape, and a test (`iter_route_contexts`) fails if one exists. An unknown `/api` path answers an anonymous caller `401`, not `404`.
- **A 422 never repeats what was sent.** A validation error names the field and the reason and drops `input`, because the input may be a password.
- **A login sweeps the sessions that have died**; `set-password` also clears the lock; the local command prints the database it wrote to.
