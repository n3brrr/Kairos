# ADR-0008: A subagent has the session's identity unless it is given a token of its own

- **Status:** accepted (spike BOOT-028, 2026-12-02)
- **Date:** 2026-12-02

## Context

ADR-0005 left one question open: whether a `.claude/agents/*.md` file in a trusted folder loads an inline MCP server with its own token. ADR-0007 and the slice 4 design (§7) need to know how far "a subagent can never run an orchestrator-only write" can be enforced, and where. This ADR records what four `claude -p` runs measured (Windows 11, Claude Code 2.1.334, `--model haiku`, run from the main checkout, which the owner had already trusted; `~/.claude.json` was not touched) and what the harness therefore claims. It does not supersede ADR-0005; it answers the question that ADR deferred.

## What was observed

| # | Question | Observed |
|---|---|---|
| 1 | What does a `PreToolUse` hook receive for a subagent's call, and do hooks run inside subagents? | Hooks run inside subagents. The payload of a subagent's call carries `agent_id` and `agent_type`; the session's own calls carry neither. A Kairos tool is named `mcp__kairos__<tool>` and the payload also has `mcp_server`. A subagent's last act arrives as a pseudo tool call, `SubagentHandback`. |
| 2 | Does an agent file in a trusted folder load an inline server with its own token? | **Yes.** `.claude/agents/<name>.md` with `mcpServers: - kairos_reviewer: {type: http, url, headers: {Authorization: "Bearer ${KAIROS_TOKEN_REVIEWER}"}}` and `tools: mcp__kairos_reviewer__get_context` connected, and the Kairos server saw the subagent as `o1` with `via=reviewer`, while the session on `kairos` was `o1` with `via=null`. |
| 3 | Can a subagent read the session's token? | **Yes, by default.** Its Bash saw `KAIROS_TOKEN` (`token=set`), and a subagent that uses the session's server speaks with the session's identity (`via=null`). With `CLAUDE_CODE_SUBPROCESS_ENV_SCRUB=1` the variable disappeared from Bash for the session and the subagent alike, **and the session's own MCP connection failed with `401`**, because `${KAIROS_TOKEN}` in `.mcp.json` is no longer expanded. The scrub is therefore not a usable boundary here. |
| 4 | Can `claude --agent <name>` restrict which subagent types it spawns? | **Yes.** An agent with `tools: Agent(spike-probe)` could spawn `spike-probe` and was refused `spike-reviewer` with `Agent type 'spike-reviewer' not found. Available agents: spike-probe`. Under `--agent`, the main thread's hook payload has `agent_type` (the agent's own name) but **no `agent_id`**, so `agent_id` alone separates a subagent from the session. |

Not tested, so not claimed: an interactive session (all runs were `-p`), a model other than haiku, other platforms, and whether a hook can be bypassed by a Bash command that builds the variable name at run time.

## Decision

1. **The server decides, the client helps.** The identity of a request always comes from the bearer token on the server (`actor_for`). A token issued with `--via NAME` makes an `ORCHESTRATOR` actor with `via` set, which `effective_kind` treats as an agent for every write (slice 4 part A). That is the only layer that binds a determined caller.
2. **Layer A, a hook** (`tools/hooks/guard_orchestrator.py`): denies a call to `mcp__kairos*__orchestrator_*` when the payload has `agent_id`, and a subagent's Bash that names `KAIROS_TOKEN` (or `KAIROS_TOKEN_*`) or calls `/mcp` through a URL or `host:port` (a folder called `mcp` is not blocked). It keys on `agent_id`, never on `agent_type`, so the session started with `claude --agent orchestrator` is not denied.
3. **Layer B, definitions**: the orchestrator is started as `claude --agent orchestrator` and lists the subagent types it may spawn with `Agent(type, …)`; every other agent file has an explicit `tools` allowlist with no `orchestrator_*` entry and no wildcard (an allowlist of an MCP tool by name was observed to work; `disallowedTools` and a wildcard in it were **not** measured, so they are not used), and a structural test enforces it. **The committed agent files carry no token and no `mcpServers` entry**: an agent file is shared by every session in the repo, while a token fixes one (agent, `via`) pair.
4. **The default is shared identity.** A subagent uses its session's connection and is told apart only by what it may call (layers A and B) and by `via` where a call declares it. This is attribution and a mitigation, not a boundary, because a subagent can read the session's token (observation 3).
5. **Opt-in: a subagent with a token of its own** (verified by observation 2). The owner issues `python -m kairos.features.agents token issue <profile> --via <name>`, exports it as `KAIROS_TOKEN_<NAME>`, and writes a **local, git-ignored** agent file with `mcpServers: - kairos_<name>: {type: http, url: http://127.0.0.1:8000/mcp, headers: {Authorization: "Bearer ${KAIROS_TOKEN_<NAME>}"}}` and `tools: mcp__kairos_<name>__<tool>, …` naming only that server's tools. The server name must differ from `kairos`, or the calls go through the session's connection. The hook's pattern `mcp__kairos(_\w+)?__orchestrator_` covers these names. Registering the repo's own profiles and wiring real sessions stays in slice 6.

## Consequences

- "Never a subagent" is a boundary only for a subagent that was given a different token on purpose. For the default (shared connection) it is a mitigation: a subagent that reads `KAIROS_TOKEN` from its environment, builds the variable name at run time, or runs a program that does, can speak as the session. Both are per-OS-user limits, as ADR-0005 already says: tokens give attribution, not isolation.
- Nothing in Kairos depends on the scrub variable; it is not recommended, because it breaks the header expansion of `.mcp.json`.
- The fixtures `tools/tests/fixtures/hook_*.json` are the payloads seen on Claude Code 2.1.334 (session data replaced by placeholders); the hook is tested against that shape. **They are not a tripwire:** nothing re-records them, so a release that renamed or dropped `agent_id` would make the hook treat every subagent as the session (it fails open) while the tests stay green. Re-record them, by repeating the spike, after every Claude Code upgrade that matters here.
- **Known limits of the hook** (it is a mitigation): a bare `env`, `printenv`, `set` or `export -p` dumps the variable without naming it; other spellings of the host (`127.1`, `[::1]`, a percent-encoded path) are not matched; the `PowerShell` tool is not covered by the matcher; a server name with a hyphen escapes the `mcp__kairos_<name>__` pattern (the server still refuses a `via` token's writes); and it can refuse harmless commands that merely mention the variable (a commit message, a `git grep`) or an `https://…/mcp` path of another site. The session, which has no `agent_id`, is never affected.
- Slice 6 wires the repo's own profiles and decides whether the owner wants per-subagent tokens by default.
