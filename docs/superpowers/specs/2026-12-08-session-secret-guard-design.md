# Keep Claude Code sessions away from other agents' access

**Date:** 2026-12-08 · **Status:** approved by the owner (2026-12-08) · **Size:** small change

## Intent

Agents do only what the owner says, but a session that loses track of its context must not reach where it should not. Today any session with a shell can read another agent's secret under `~/.kairos/`, or enter the container and issue tokens or change the owner's password.

**Goal:** such a call is refused, with a message that says why. **Non-goal:** stopping a session that sets out to get around it. **Anti-goal:** a guard that gets in the way of normal development.

## Approaches

- **A. Guards in Claude Code (chosen by the owner).** Cheap and no friction; a barrier, not a boundary.
- B. Keep no secret on disk: each start approved in the app. More friction, and the container stays reachable.
- C. Run agents in WSL2 or a container. A real boundary, at the cost of a new environment. Goes to `docs/FEATURES.md`.

## What is refused

For **every** Claude Code session in this repo, subagent or not:

| Refused | Still allowed |
|---|---|
| Reading, searching or writing under `~/.kairos/` (or `KAIROS_HOME`), with the file tools or a shell command | `python tools/kairos_agent.py join` |
| `python tools/kairos_agent.py start` (it would run Claude with another agent's secret) | Setting `KAIROS_HOME` to a scratch folder |
| `docker exec`, `docker cp`, `docker compose exec/run/cp` on Kairos, and any command that mounts the `kairos-data` volume | `docker compose up`, `down`, `ps`, `logs`, `build`; verifying the chain with `… exec kairos python -m kairos.features.history` |

The owner runs the refused commands in their own terminal, as today.

## How

- A new unit-tested hook in `tools/hooks/` for `Bash`, `PowerShell`, `Read`, `Grep`, `Glob`, `Edit` and `Write`, plus `Read` deny rules for `~/.kairos/**` in `.claude/settings.json`. Unreadable input lets the call through, like the other guards.
- ADR-0010 records the decision and its limits; `CLAUDE.md` and `docs/STATUS.md` are updated.

## Limits (accepted)

- A script that builds the path or the command at run time gets through, and so does a session that edits the hook.
- It covers sessions in this repo only. Wiring agents to other repositories would need it there too.
- A search started above the home folder is not recognised as reaching `~/.kairos/`.

## Left to the builder

Matching patterns, messages and the test table.
