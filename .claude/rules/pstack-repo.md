---
paths:
  - "backend/**"
  - "frontend/**"
  - "tools/**"
---

# pstack in this repo

When a pstack skill and `CLAUDE.md` disagree, `CLAUDE.md` wins. The quota rules live in the owner's own user-level rules, not in this repo; this file holds only what is specific to Kairos:

- Branches, worktrees, commits and pull requests follow "Git flow" in `CLAUDE.md`, not pstack's Opening a PR or Shipping playbooks. Nothing merges but the owner.
- Done means `python tools/check.py` passes with its output read. Chat with the owner is in Spanish; everything else is in English.
- Work starts from an approved spec and a plan (`docs/superpowers/`). Do not replace them with pstack's planning, including the prototype-first approach of `/pstack:poteto-mode`, unless the owner asks.
- The repo's own `reviewer` agent is defined with `model: opus`; that is the exception to the "no Opus" quota rule.
