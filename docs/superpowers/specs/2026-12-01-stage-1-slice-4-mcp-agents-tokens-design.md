# Stage 1, slice 4: MCP, agents and tokens (design)

**Date:** 2026-12-01 · **Status:** draft, waiting for the owner's approval · **Parent:** [`2026-11-26-stage-1-decomposition-design.md`](2026-11-26-stage-1-decomposition-design.md), [`2026-11-26-kairos-design.md`](2026-11-26-kairos-design.md) §2, §6.7 to §6.9, §8, §9 · **Builds on:** [ADR-0005](../../adr/0005-agents-over-mcp-with-tokens.md), the slice 3 design §7 ([`2026-11-30-stage-1-slice-3-rest-owner-login-design.md`](2026-11-30-stage-1-slice-3-rest-owner-login-design.md)), [ADR-0007](../../adr/0007-orchestrator-proposes-projects.md).

## 1. Intent and why

Kairos exists so that Claude Code sessions, each with its own identity and limits, build things together while the owner decides. Until now only the owner can reach the use cases (REST, slice 3). This slice opens the second door: agents connect over MCP and call the **same** use cases as an `Actor` of their own kind. After it, an agent can read what it was assigned, start it, record evidence, submit it for review, and propose work; the orchestrator can also assign, triage, create epics, propose projects and register agents inside its scope. Slice 6 (dogfood) cannot start without it.

The hard part is not the tools, which are thin. It is **who is calling**. The owner's rulings still stand: agents never approve, cancel or delete; the orchestrator session (never one of its subagents) proposes projects, creates epics and registers agents. Today "never a subagent" is advisory, because `via` is a label the caller declares (ADR-0005, ADR-0007). This slice makes the server the one that knows.

## 2. Goals, non-goals, anti-goals

**Goals**
- A **token** per agent identity: 256-bit random, shown once, stored only as a hash, revocable, with `last_used_at`. The owner issues and revokes tokens with a local command.
- **Identity from the token, never from the client.** The server builds the `Actor` (kind, id and `via`) from the stored token and the stored profile on every request, and cross-checks `Actor.kind` with the profile's kind.
- A Streamable HTTP MCP endpoint at `/mcp`, in the same process and port as the API, with `Origin` and `Host` validation and a bearer token on every request.
- The agent tools and the orchestrator tools of design §8, each a thin translation of an existing use case or query; a domain `Rejected` becomes a tool error the agent can read (gates included).
- A harness that keeps a subagent from acting as the orchestrator, in the three layers the owner decided on 2026-11-30 (hook, subagent definitions, server).
- `.mcp.json` in the repo, so a Claude Code session in this folder connects with one environment variable.

**Non-goals** (later or never)
- REST routes and screens for tokens (slice 5 needs them for "agent and token management"; the local command goes through the same use case, so nothing is redone).
- Token expiry and rotation schedules, OAuth, passkeys, several owners.
- MCP resources and prompts (tools only), server-sent events, real time (stage 2).
- The stdio proxy of ADR-0005: it stays documented as an escape hatch, not built.
- Registering the repo's own agents and importing tasks: slice 6.

**Anti-goals** (a failure even if it technically works)
- An agent, or any token, approving, cancelling or deleting through any door, including MCP tools added later.
- A permission rule written in a tool instead of `domain/` (golden rule 1).
- A token in a log line, an event, an error body, a tool result or the repo; or a token that works on the owner's routes (or the owner's cookie on `/mcp`).
- Trusting `via`, a kind or an id sent by the client.
- A claim that a subagent cannot reach an orchestrator tool that the spike or a test did not prove.

## 3. Constraints

- Golden rules 1 to 9 of `CLAUDE.md` apply. No Anthropic API: Claude Code sessions connect to Kairos, Kairos never calls Claude.
- ADR-0005 stands: Streamable HTTP, `Authorization: Bearer ${KAIROS_TOKEN}`, identity per request (Claude Code sent no `Mcp-Session-Id` in the spike), distinct server name for a subagent's own token (`kairos_<name>`, not `kairos`), token variable names that avoid the ones Claude Code treats as credentials.
- The port listens on `127.0.0.1` only; `/mcp` shares the one container and port `8000` (the spike used `8765`; `.mcp.json` uses `8000`).
- Python tooling through `uv`, JavaScript through `pnpm`. A new dependency (the official `mcp` SDK, `2.3.0` in the spike) is added with `uv add --project backend`, and its version is pinned by the lockfile.
- The owner uses a Claude Pro quota: the whole slice spends at most **6** `claude -p` runs, on the cheapest model: **1** smoke call in PR B and **5** for the spike in PR C (§7.1).
- Each PR passes `python tools/check.py`. English everywhere; commits end with the `Co-Authored-By` line.

## 4. Approaches

| Question | Chosen | Why the others lose |
|---|---|---|
| **How the server knows who is calling** | Per-request bearer token, looked up by hash on every request | MCP session state: Claude Code sent no session id in the spike, so identity would hang on nothing. A client-declared `via`: advisory only, the problem this slice exists to solve. |
| **Token hash** | SHA-256 of a 256-bit random token | argon2id is for low-entropy passwords; a random 256-bit secret needs no stretching and the lookup must be fast, per request. |
| **Tools** | A thin layer over `TaskService`, `RegistryService` and the queries, acting as the `Actor` built from the token | Separate agent-specific services would be a second door (golden rule 1, ADR-0003). |
| **Issuing tokens** *(the owner chose, 2026-12-01)* | A local command now; REST and screens in slice 5 | REST now widens the "minimum surface" the owner asked for in slice 3; both now doubles the work for no gain. |
| **Delivery** *(the owner chose, 2026-12-01)* | Three pull requests, in order (§9) | One large PR is unreviewable; a spike-only PR leaves nothing running. |
| **MCP implementation** | The official `mcp` Python SDK, mounted in the FastAPI app (verified by the spike) | A hand-written JSON-RPC server would copy a protocol that moves. |
| **Subagent identity** | Layers A, B and C of the slice 3 design §7, with a measured fallback (§7.3) | A hook alone stops mistakes and prompt injection, not a determined caller in the same OS user; a token alone depends on what the client lets a subagent read. |

## 5. The design: tokens and identity (PR A)

### 5.1 Data (migration `0004`)

`agent_tokens`: `id` (a random public handle, `tok_` plus 16 hex characters, safe to show and to log), `agent_id` (references `agents`), `via` (the subagent name this token speaks for, `NULL` for the session's own token), `token_hash` (unique), `created_at`, `last_used_at`, `revoked_at`. A partial unique index allows **one active token per (`agent_id`, `via`)**. Never edit migrations `0001` to `0003`.

Events (appended in the same transaction, hash-chained as everything else): `token_issued` and `token_revoked`, with `{token_id, agent_id, via}` as payload and the owner as actor. **The token itself is never in an event.**

### 5.2 The rules (pure, in `domain/tokens.py`)

- Token shape: `kai_` followed by 43 URL-safe base64 characters (256 bits). A pure `well_formed(token)` lets the server refuse garbage before touching the database.
- `decide_issue_token(actor, profile, via, active_exists)`: only the owner (design §6.7: "tokens: no" for the orchestrator and agents); the profile must exist (`not_found`); one active token per (agent, `via`) (`already_exists`); `via` is `None` or a short identifier (`Identifier` rules).
- `decide_revoke_token(actor, token)`: only the owner; unknown id `not_found`; revoking a revoked token is `wrong_status`.
- `should_touch(now, last_used_at)`: refresh `last_used_at` at most once a minute, so authenticating stays a read.
- `actor_for(profile, via) -> Actor`: the **only** place an `Actor` is built from stored facts: `kind` comes from `profile.kind`, `id` from `profile.id`, `via` from the token row. Nothing the client sends is an input.
- **Which profile a `via` token belongs to.** A token with `via` speaks for a subagent *of the session that owns the profile*: it is issued for that session's profile (the orchestrator's for the orchestrator's subagents, a worker's for a worker's subagents) and carries that profile's kind and scope. It does not create a new agent.
- **Session versus subagent, in the domain.** The slice 3 design §7 C says a subagent token "can never run an orchestrator action", but today the domain only withholds three of them (propose a project or a status, create an epic, register an agent: ADR-0007). This slice makes it the rule for **every write the policy grants to the orchestrator and not to an agent** (triage moves, assignment and unassignment, dependencies, epics, proposals, registrations): an `ORCHESTRATOR` actor with `via` set is treated as an `AGENT` for every write, through **one helper** in `domain/actor.py` that the policy functions call instead of reading `actor.kind` themselves. Reads are not narrowed: a subagent reads what its session reads (the session could hand it the same text), so task visibility stays as it is and the registry read rule of `domain/visibility.py` is brought in line with it. This extends ADR-0007 from three actions to the whole role; it needs no new ADR, because it applies the owner's 2026-11-30 ruling as it was stated, and it goes in PR A with the token that makes `via` trustworthy. A worker's subagent (`AGENT` with `via`) already has exactly its session's rights, as design §6.8 says.

### 5.3 Use cases (`features/tokens/`)

`TokenService`: `issue(owner, agent_id, via) -> Issued | Rejected` (returns the secret **once**), `revoke(owner, token_id)`, `list_tokens(owner)` (handles, agents, `via`, dates; never a hash), and `authenticate(bearer) -> Actor | None`. `authenticate` hashes the bearer, looks it up, refuses a revoked or unknown token and a token whose profile no longer exists, touches `last_used_at` per the rule, and returns `actor_for(...)`. A revoked token fails on its **next** request: nothing is cached.

### 5.4 The local command

`python -m kairos.features.agents token issue <agent-id> [--via NAME]`, `token revoke <token-id>`, `token list`, with `--data-dir` like the owner command. `issue` prints the secret once and a reminder that it cannot be shown again; it never takes the secret from, or puts it in, an argument or a log. In Docker: `docker compose exec kairos python -m kairos.features.agents token issue <agent-id>`. Exit `0` done, `1` refused, `2` no data folder. Registering the profile itself stays an owner (or orchestrator) use case; this command only handles tokens.

## 6. The design: `/mcp` and the tools (PR B and C)

### 6.1 The endpoint

- Mounted at `/mcp` in the app. A middleware reads `Authorization: Bearer`, calls `TokenService.authenticate`, and puts the `Actor` in a `ContextVar` for the request (verified per request by the spike, row 9). Missing, malformed, unknown or revoked token: `401`. A foreign `Origin`: `403`. A foreign `Host`: `421` (spike row 8). The owner's session cookie opens nothing here, and a bearer token opens nothing under `/api` (the REST guard reads only the cookie); both are tests.
- `/mcp` is a mount, outside the `/api` guard, so its own default-deny is a test: **every method on every path under `/mcp`** without a valid token answers `401` (or `403`/`421` for origin and host), and the middleware wraps the whole mount.
- Every response carries `Cache-Control: no-store`.

### 6.2 The tools

Names are the builder's to finish, with two fixed points: **every tool reserved for the orchestrator starts with `orchestrator_`** (so a hook can match them with one pattern), and every tool takes its inputs as Pydantic models and returns Pydantic models, reusing the REST response models where the shape is the same (golden rule 4).

| Group | Tools (design §8) | Use case behind it |
|---|---|---|
| **Agent** | get my context (profile, queue, the task in progress, requests waiting on the owner); list my tasks; view a task; start a task; release a task with a reason; comment; update the fields an agent may change; attach evidence to a criterion; submit for review with a summary; propose a task; request cancellation; add and move subtasks | `TaskQueries`, `TaskService` |
| **Orchestrator** (`orchestrator_*`) | list all tasks, agents and projects; assign and unassign; triage a proposal (move it); add and remove dependencies; create an epic; propose opening a project or changing a project's status (with a summary and files); list its own pending proposals; register an agent profile | `TaskService`, `RegistryService`, `RegistryQueries` |

Splitting an epic into proposals is the agent tool "propose a task" with `parent_id` set; it needs no tool of its own. There is no tool that approves, cancels, deletes, resolves a request or a proposal, or touches a token: those use cases do not exist for an agent, and the domain refuses them anyway.

**No permission lives in a tool.** A tool builds its input, calls the use case with the `Actor` from the `ContextVar`, and translates the result. `tools/list` shows an actor only the tools its kind may use, as a convenience; the domain is what refuses. That has two shapes, and the tests say which is which: an `orchestrator_*` **write** called by an agent, or by a subagent token, is refused by the domain (`not_permitted`) and writes nothing; an `orchestrator_*` **read** (list all tasks, agents, projects) called by an agent is not an error, it returns only what that actor may see, never more. A `Rejected` becomes an MCP tool error whose text is the same `Problem` body REST uses (code, message, gates), so the agent reads exactly why a gate failed. **Submit for review** is two use cases in order (write the delivery summary, then move to review): the summary is a field the agent owns, so a failed move leaves nothing the agent should not have written; if the builder prefers one use case, it is a `TaskService` method, not a tool-layer workaround.

### 6.3 Contract tests

A real MCP client (the SDK's, over an in-process transport) drives each tool as each actor kind, as the design asks (§14): the tool list per kind, every `Rejected` path of the rejection table surfacing as a readable tool error, and the identity checks of §8.

## 7. The design: the harness (PR C)

### 7.1 The spike first (the first task of PR C)

At most **5** `claude -p` runs, cheapest model, recorded in a new **ADR-0008** (ADR-0005 is accepted and stays as it is). **Where it runs:** from the main checkout (`D:\FuckEstudios\Idiomas\Kairos`), which is already a trusted folder because the owner works in it; the throwaway agent file and settings are untracked, git-ignored files that are deleted afterwards, and `~/.claude.json` is never edited by the builder (a security-sensitive file). If a run shows the folder is not trusted, the plan stops once and asks the owner to start an interactive `claude` there and accept the dialog; it does not work around it. **How the runs are spent** (a guide, the builder may combine): run 1 answers points 1 and 3 together (a subagent that calls a Kairos tool and checks, without printing it, whether the token variable is set in its Bash); run 2 answers point 2; run 3 answers point 4; runs 4 and 5 are the reserve. PR B's single smoke call is separate (6 in the slice). It answers four things on the installed build, and PR C's layers depend on the answers:

1. What the `PreToolUse` hook receives for a call made by a subagent (`agent_id`, `agent_type`), and whether project hooks run inside subagents.
2. Whether a `.claude/agents/*.md` file in a trusted folder loads an inline `mcpServers` entry with its own token and a distinct server name (the route ADR-0005 left unverified), and that the server sees the subagent's identity.
3. Whether `CLAUDE_CODE_SUBPROCESS_ENV_SCRUB` removes `KAIROS_TOKEN` (and the subagents' tokens) from a subagent's Bash.
4. Whether an agent definition run with `claude --agent orchestrator` can restrict which subagent types it may spawn.

### 7.2 The three layers

- **A. A client hook**, `tools/hooks/guard_orchestrator.py`, unit-tested like the others and wired in `.claude/settings.json`: it denies `mcp__kairos__orchestrator_*` when the hook input carries `agent_id`, and blocks a subagent's Bash from naming the token variables or calling `/mcp`.
- **B. Subagent definitions** in `.claude/agents/`: the orchestrator runs as `claude --agent orchestrator` and may spawn only the known subagent types, each with `disallowedTools` for `mcp__kairos__orchestrator_*`. `tools/tests/test_claude_config.py` is extended to check it. **The committed agent files carry no token and no `mcpServers` entry.** The agent files are shared by every session in the repo, while a token fixes one (agent, `via`) pair: the same `backend.md` would be the orchestrator's subagent in one session and a worker's in another. So the default is the one ADR-0005 describes (a subagent shares its session's connection, attributed by the tools it is allowed to call, which A and B already restrict), and a subagent with a token of its own is an **opt-in recipe** written up in ADR-0008 from what the spike verified: the owner issues `token issue <profile> --via <name>`, exports the variable, and adds the inline server to a local, git-ignored agent file. Registering the repo's own profiles and wiring real sessions stays in slice 6.
- **C. The server**: a token issued with `--via` makes the server build an `Actor` with `via` set, so `is_plain_orchestrator` is false and the domain refuses proposals, epics and registrations (ADR-0007), whatever the client claims. The cross-check of `Actor.kind` with the stored profile kind is in `actor_for`, never in the client's hands.

A and B stop mistakes and prompt injection. Only C stops a determined caller in the same OS user, and only to the extent the spike shows a subagent cannot read the session's token (§7.1, point 3).

### 7.3 If the spike says no

The spike's answers decide what is claimed, not what is hoped. If a subagent can read the session's token, or the agent-file route does not load its own server, then C holds only for subagents that were given a different token on purpose, A and B stay as defence in depth, and `docs/STATUS.md` and ADR-0008 say plainly that "never a subagent" is still a mitigation, not a boundary. The slice does not stop for this: it ships what is proven and records the rest as an open risk.

### 7.4 `.mcp.json`

Committed in PR B, with the shape ADR-0005 verified and the repo's port:

```json
{ "mcpServers": { "kairos": { "type": "http", "url": "http://127.0.0.1:8000/mcp",
  "headers": { "Authorization": "Bearer ${KAIROS_TOKEN}" } } } }
```

`CLAUDE.md` gets the command table row for the token command and a short "connect an agent" recipe: issue the token, put it in `KAIROS_TOKEN`, `claude mcp list` as the health check (a missing variable shows as a failed server and a `Missing environment variables` warning).

## 8. Tests

Table-driven and structural, in the style of slices 1 to 3:

- **Rules:** `decide_issue_token` and `decide_revoke_token` over every actor kind; `well_formed` over garbage; `should_touch`; `actor_for` cannot take kind or id from anywhere but the profile (a property test).
- **Service:** issue then authenticate; revoke takes effect on the next request; a deleted profile or a second active token for the same (agent, `via`) is refused; two issues racing leave one active token; the secret is never in an event, a log line or a listing; `last_used_at` moves at most once a minute.
- **The door:** the `401`/`403`/`421` matrix on `/mcp`; every method and path under `/mcp` is private; the owner's cookie does not open `/mcp` and a bearer token does not open `/api`; identity is per request (two tokens on one connection); a client-sent `via` or kind is ignored.
- **Tools:** one contract test per tool and actor kind with a real client; an agent token calling an `orchestrator_*` **write** is refused by the domain and nothing is written, and calling an `orchestrator_*` **read** returns only what that agent may see; an orchestrator token **with `via`** is refused every orchestrator-only write (triage, assign, unassign, dependencies, epics, proposals, registrations) and reads what its session reads; every `Rejected` code reaches the agent as a readable error; no response carries a hash or a token.
- **Domain:** a table over (actor kind, `via` set or not, action) for every orchestrator-only write, with the expected answer written by hand, as the policy test of slice 1 does.
- **Harness:** unit tests of the hook over real hook inputs recorded by the spike; the structural test of the agent definitions.
- **Mutation checks** that must fail the suite: dropping the kind cross-check, reading `via` from the client, skipping the revoke check, treating a `via` orchestrator as the session for one orchestrator-only write, letting an agent's `orchestrator_*` read return the whole list, and removing the `/mcp` middleware.

## 9. Delivery

Three pull requests, in order, each from `origin/main` after the previous one is merged, each verified in Docker (`docker compose up -d --build --wait`):

- **A: tokens and identity.** Migration `0004`, `domain/tokens.py`, `TokenService`, the local command, the session-versus-subagent rule in the domain (§5.2) with its table test, the identity tests. Nothing is reachable over the network yet.
- **B: `/mcp` and the agent tools.** The SDK dependency, the middleware and mount, the agent tools, `.mcp.json`, the contract tests, a real Claude Code session connecting (`claude mcp list`, one `claude -p` call).
- **C: the orchestrator tools and the harness.** The spike and ADR-0008 first, then the `orchestrator_*` tools, the hook, the agent definitions and the extended structural test.

Each PR has an independent review of the whole branch before it opens; native execution is the default.

## 10. My calls (not agreed; the owner may change them)

- **Tokens do not expire**, they are revoked. One owner, one machine, loopback only; an expiry would only break a running session.
- **SHA-256**, a public `tok_…` handle for listings and events, and a partial unique index for one active token per (agent, `via`). Rotation is revoke then issue.
- **`orchestrator_` prefix** on every tool only the orchestrator may use.
- **`last_used_at` refreshed at most once a minute.**
- **Submit for review** as two use cases in order, unless the builder adds one.
- **`/mcp` on port 8000**, the same as the API.
- **Tools only**, no MCP resources or prompts.
- **A subagent is an agent for every write** (the whole orchestrator role, not three actions) and reads what its session reads. This applies the owner's words of 2026-11-30 ("a subagent token can never run an orchestrator action") and goes beyond ADR-0007's list of three; the owner may narrow it.
- **The committed agent files hold no tokens**; per-subagent tokens are an opt-in recipe from the spike.
- **The spike runs in the already-trusted main checkout**, and the builder never edits `~/.claude.json`; the whole slice spends at most 6 `claude -p` runs.

## 11. Left to the builder

The exact tool names (beyond the prefix), the SDK wiring and transport details, the module layout under `features/tokens/`, `features/agents/` and `features/mcp/`, the command's argument spelling, how `tools/list` filtering is expressed, and the contents of the hook's deny message.
