# ADR-0009: Agents request their own access, and the owner grants it

- **Status:** accepted (slice 6 design, 2026-12-07)
- **Date:** 2026-12-07

## Context

Under ADR-0005 the owner registers a profile, issues a token and copies the secret into a session. The owner wants to ask a session in the terminal to join, and to say yes or no in the app. A session that has no token has no identity, so something must accept a request from an unidentified caller. This extends ADR-0005; tokens, their storage and `/mcp` do not change.

## Decision

1. **One unidentified write.** `POST /api/access-requests` is on the `/api` allow-list. It only stores a pending request: agent id, kind, task types, projects and the SHA-256 of a secret the caller generated and keeps. The server never sees the secret and never sends one back.
2. **The owner decides.** Approving creates the profile and stores the token under that hash in one transaction; rejecting needs a note and grants nothing. A request is approved as shown or rejected.
3. **Limits.** It refuses any request that carries an `Origin` header (so no web page can file one), the ids `owner` and `system`, an id that already exists, and more than 5 waiting; a waiting enrolment expires after 1 hour. The history records it as the system's act, not the agent's.
4. **Asking for more** (task types, projects) is the MCP tool `request_access`, with the agent's token; a subagent token is refused. It does not expire.
5. **An approved project reaches its proposer:** approving the opening of a project adds it to the profile that proposed it.
6. A short code (the first 6 characters of the hash) shows in the terminal and on the card, so the owner can match them.

## Consequences

- No secret is copied by hand and none is shown in a session transcript.
- **Any process on this computer can file a request**, with any id and scope it likes, including `orchestrator`. It gains nothing unless the owner approves, so the card must show the kind, the scope and the code. It can also keep the door shut: five junk requests block new ones, they can be filed again as soon as they expire, and one id can be held that way indefinitely. The owner can then reject them in the app, or register the agent and issue its token the old way. Its refusals differ, so a caller can also learn which agent ids exist.
- Each accepted request adds an event to a history that cannot be trimmed.
- A subagent that shares its session's connection can call `request_access` as the session (ADR-0008); the owner's approval is still required.
- The secret now lives in a file of the owner's user account; any process of that user can read it, which is the same limit ADR-0005 already states for tokens.
- A profile's scope is no longer fixed at registration: it grows only through an owner's approval, recorded as `agent_scope_widened`.
