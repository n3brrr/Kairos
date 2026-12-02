"""The orchestrator's agent file lists exactly the `orchestrator_*` tools the server offers."""

from pathlib import Path

from fastapi import FastAPI

from kairos.domain.actor import ActorKind

from .conftest import issue, register, tool_names

AGENT_FILE = Path(__file__).resolve().parents[3] / ".claude" / "agents" / "orchestrator.md"


def _listed_orchestrator_tools() -> set[str]:
    tools_line = next(
        line
        for line in AGENT_FILE.read_text(encoding="utf-8").splitlines()
        if line.startswith("tools:")
    )
    entries = [entry.strip() for entry in tools_line.removeprefix("tools:").split(",")]
    return {
        e.removeprefix("mcp__kairos__")
        for e in entries
        if e.startswith("mcp__kairos__orchestrator_")
    }


def test_the_agent_file_and_the_server_agree_on_the_orchestrator_tools(live: str, app: FastAPI):
    register(app, "o1", ActorKind.ORCHESTRATOR)
    offered = {n for n in tool_names(live, issue(app, "o1")) if n.startswith("orchestrator_")}
    assert offered, "the session must see its tools"
    assert _listed_orchestrator_tools() == offered
