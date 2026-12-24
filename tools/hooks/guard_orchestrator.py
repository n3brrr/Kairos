"""PreToolUse hook: keeps a subagent off the orchestrator's tools and off the token.

Layer A of the harness (ADR-0008). Claude Code puts `agent_id` in the payload of a call made by a
subagent and leaves it out of the session's own calls (also when the session runs as
`claude --agent orchestrator`, which only adds `agent_type`). So the rule keys on `agent_id`:

- a subagent calling `mcp__kairos*__orchestrator_*` is denied;
- a subagent's Bash or PowerShell command that names
  `KAIROS_TOKEN` (or `KAIROS_TOKEN_*`) or calls the `/mcp` endpoint of a URL is denied.

This stops mistakes and prompt injection, not a determined caller: the server decides who a
caller is from its token (golden rule 1). Denying prints the reason to stderr and exits 2, like
`guard_bash.py`; anything else, unreadable input included, exits 0: the guard never breaks a
session.
"""

import json
import re
import sys
from typing import Any

_ORCHESTRATOR_TOOL = re.compile(r"mcp__kairos(_\w+)?__orchestrator_")
_TOKEN_VARIABLE = re.compile(r"KAIROS_TOKEN", re.IGNORECASE)
# The `/mcp` of a URL or of `host:port` (not a folder called `mcp`, nor `.mcp.json`).
_MCP_DOOR = re.compile(
    r"(?:https?://|\b(?:localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])(?::\d+)?)[^\s'\"]*?/mcp(?![\w.-])",
    re.IGNORECASE,
)


def _bash_reason(command: object) -> str | None:
    if not isinstance(command, str):
        return None
    if _TOKEN_VARIABLE.search(command):
        return "a subagent may not read the Kairos token: it belongs to the session"
    if _MCP_DOOR.search(command):
        return "a subagent may not call the Kairos /mcp endpoint by hand: use the tools"
    return None


def decide(payload: dict[str, Any]) -> str | None:
    """Return why this call must be denied, or None if it may run."""
    if payload.get("agent_id") is None:
        return None  # the session itself, not a subagent
    tool = payload.get("tool_name")
    if not isinstance(tool, str):
        return None
    if _ORCHESTRATOR_TOOL.match(tool):
        return "orchestrator tools belong to the orchestrator session, not to its subagents"
    if tool in ("Bash", "PowerShell"):
        tool_input = payload.get("tool_input")
        if isinstance(tool_input, dict):
            return _bash_reason(tool_input.get("command"))  # pyright: ignore[reportUnknownMemberType]
    return None


def main() -> int:
    try:
        payload = json.load(sys.stdin)
    except ValueError:
        return 0
    if not isinstance(payload, dict):
        return 0
    reason = decide(payload)  # pyright: ignore[reportUnknownArgumentType]
    if reason:
        print(f"Blocked by project guard: {reason}", file=sys.stderr)
        return 2
    return 0


if __name__ == "__main__":
    sys.exit(main())
