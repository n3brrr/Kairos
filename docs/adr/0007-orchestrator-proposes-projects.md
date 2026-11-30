# ADR-0007: The orchestrator proposes projects, creates epics and registers agents within its scope

- **Status:** accepted
- **Date:** 2026-11-30

## Context

The slice 2 plan said projects, epics and agent profiles are created by the owner only. That was the builder's call; the design never said it, and the owner corrected it. An orchestrator session already distributes work, so it needs to open the containers the work goes into and to register the agents it distributes to. At the same time the golden rules still hold: agents never approve, cancel or delete, and nobody can grant itself scope.

## Decision

- **Projects:** the owner opens a project and changes its status directly. The orchestrator (a session that is the orchestrator, never one of its subagents) can only **propose** opening a project or moving it to any status. A proposal carries a summary and the files involved, and the owner reads both and approves or rejects it, like a pull request. A proposed project does not exist until it is approved. One proposal may be pending per project. Nobody but the owner deletes a project.
- **Epics:** the owner and the orchestrator create them directly. An epic has no status of its own and carries no permission. The orchestrator only creates them in a project it holds.
- **Agent profiles:** the owner registers any profile. The orchestrator registers only an `agent` profile (never an orchestrator profile), only with projects and task types it holds itself, a queue no longer than its own, and never over an existing id. A status proposal is limited to a project the orchestrator holds (opening a new project cannot be: it is nobody's yet, and the owner decides). Changing an existing profile, and tokens, stay with the owner.

Task approval requests (spec §6.6) are unchanged. Project proposals are a separate record, because they refer to a project that may not exist yet.

## Consequences

- A new `project_proposals` table and three event types (`project_proposed`, `project_proposal_resolved`, `project_status_changed`); the history stays append-only.
- Registering a profile, creating an epic and proposing all depend on the orchestrator's own stored profile, so the service loads it before deciding; an orchestrator with no stored profile can do none of them.
- **"Never a subagent" is advisory until slice 4.** ADR-0005 says subagents share the session token and `via` is a label the client declares, so a subagent that omits `via` cannot be told from the orchestrator. The rule is enforced in the domain and tested against an honest caller; it becomes a real boundary only when the server derives `via` from a per-subagent token. What still holds today: projects need the owner's approval, and epics and agents stay inside the orchestrator's own scope.
- Slice 4 must decide who may issue a token for an agent that an orchestrator registered, and must build the actor's `via` from the token.
- The spec (§2, §6.1, §6.6, the permission table) and the orchestrator agent definition were amended in the same pull request.
