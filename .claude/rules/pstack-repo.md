---
paths:
  - "backend/**"
  - "frontend/**"
  - "tools/**"
---

# pstack in this repo (local trial)

pstack is installed at local scope in the main checkout as a trial, so it is not present in a clone or in a worktree. When a pstack skill and `CLAUDE.md` disagree, `CLAUDE.md` wins:

- Branches, worktrees, commits and pull requests follow "Git flow" in `CLAUDE.md`, not pstack's Opening a PR or Shipping playbooks. Nothing merges but the owner.
- Done means `python tools/check.py` passes with its output read. Chat with the owner is in Spanish; everything else is in English.
- Work starts from an approved spec and a plan (`docs/superpowers/`). Do not replace them with pstack's planning, including the prototype-first approach of `/pstack:poteto-mode`, unless the owner asks.
- Ask first before installs, paid or external actions, deploys and destructive or history-rewriting Git.

## Pro plan quota

- Never use `opus` or `fable` unless the owner names one for this task. The one standing exception is the repo's own `reviewer` agent, which is defined with `model: opus`.
- Run `swarm`, `arena` and `interrogate` only when the owner asks. Prefer one subagent unless the work splits into independent parts.
- Keep subagent briefs short (goal, file paths, done check) and ask for short reports.
- Verification uses the cheapest check that proves the claim: the failing test, one command, or `python tools/check.py`.
