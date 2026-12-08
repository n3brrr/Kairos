# Session Secret Guard Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (native, the owner's default). Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A Claude Code session in this repo cannot, by mistake, reach another agent's secret or the real board's container.

**Architecture:** One stdlib-only `PreToolUse` hook, reusing the command splitting of `guard_bash.py`, plus `deny` rules in the project settings.

**Tech Stack:** Python (stdlib), pytest.

**Spec:** [`../specs/2026-12-08-session-secret-guard-design.md`](../specs/2026-12-08-session-secret-guard-design.md)

## Global Constraints

- It applies to every session, subagent or not. Unreadable input exits `0`.
- What is refused and what stays allowed is the table in the spec.
- A refusal prints `Blocked by project guard: <why>` and exits `2`.

## Review Focus

1. A Windows path with backslashes (`C:\Users\x\.kairos\agents\a.json`) is recognised.
2. The history exception cannot carry a second command behind it.
3. A commit message or `git grep` that names the folder is not refused.
4. `src/kairos/`, `kairos.db` and `python -m kairos.features.history` on the host are not refused.
5. A command wrapped in `bash -c "..."` is still read.

---

### Task 1: The guard, its wiring and its record

**Files:** Create `tools/hooks/guard_secrets.py`, `tools/tests/test_guard_secrets.py`, `docs/adr/0010-guard-sessions-from-other-agents-access.md`; modify `.claude/settings.json`, `tools/tests/test_claude_config.py`, `CLAUDE.md`, `docs/FEATURES.md`, `docs/STATUS.md`, `docs/bootstrap-tasks.md`.

**Interfaces:** `guard_secrets.decide(payload: dict[str, Any]) -> str | None`.

- [ ] Failing table tests for `decide`: every row of the spec's table, both columns, and the Review Focus.
- [ ] Failing structural test: the hook is wired for `Bash`, `PowerShell`, `Read`, `Grep`, `Glob`, `Edit`, `Write`; settings deny `Read(~/.kairos/**)` and `Edit(~/.kairos/**)`.
- [ ] `uv run --project backend pytest tools/tests -q`: FAIL.
- [ ] Implement and wire; run again: PASS.
- [ ] Docs; `python tools/check.py`: `check: OK`. Commit, review, PR.
