# ADR-0011: The secrets guard refuses acts, not mentions

- **Status:** accepted (owner's request, 2026-12-08)
- **Date:** 2026-12-08

## Context

The guard of ADR-0010 refused any command whose text named `~/.kairos/` or `kairos_agent.py start`. That blocked ordinary work on this repo: editing documentation from a shell, searching for the words, even writing the guard's own tests. The owner asked for it to stop getting in the way.

## Decision

This replaces the last consequence of ADR-0010; its decision stands. The guard reads what a command would do:

- Here-documents and PowerShell here-strings are text, unless a shell reads them.
- `echo` and `printf` are judged by where they redirect and what they substitute; `grep` and `rg` by where they search, not by the pattern.
- `git` and `gh` commands are not judged for the folder.
- `start` is refused when a command runs it, not when it names it; asking for its help is allowed.

## Consequences

- A script fed to Python or another interpreter through a here-document is no longer read. Code passed with `-c`, the file tools and plain commands still are.
- It remains a mitigation for a session that lost track, not a boundary.
