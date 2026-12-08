# ADR-0010: Guard sessions from other agents' access, without claiming a boundary

- **Status:** accepted (design BOOT-054, 2026-12-08)
- **Date:** 2026-12-08

## Context

ADR-0009 keeps each agent's secret in a file of the owner's user account. Agent sessions run as that user and have a shell, so one could read another's secret. They could also run `docker compose exec` against the Kairos container, where a local command issues a token for any agent and another sets the owner's password: with it a session could approve its own work. The server's rules cannot help, because this goes around the server. The owner's concern is a session that loses track of its context, not one that attacks.

## Decision

1. A `PreToolUse` hook, `tools/hooks/guard_secrets.py`, refuses in **every** session of this repo: reaching `~/.kairos/` (or `KAIROS_HOME`), `kairos_agent.py start`, and getting into the Kairos container or mounting its data volume. Verifying the event chain inside the container stays allowed, because it only reads.
2. `.claude/settings.json` also denies `Read` and `Edit` on `~/.kairos/**`.
3. The owner runs the refused commands in their own terminal.

Rejected: keeping no secret on disk (a click per session start, and the container stays reachable). Postponed: running agents in WSL2 or a container, which would be a real boundary (`docs/FEATURES.md`).

## Consequences

- This is a mitigation, **not a boundary**. A path or command built at run time, a script that does it, or a session that edits the hook or the settings gets through.
- It covers sessions of this repo only; another repository wired to Kairos needs the same guard.
- A search started above the home folder is not recognised as reaching `~/.kairos/`, and `docker exec` on a container named without "kairos" (by its hex id) is not recognised either.
- A command that merely mentions the folder is refused, except `git commit`, `git grep`, `gh pr` and `gh issue`.
