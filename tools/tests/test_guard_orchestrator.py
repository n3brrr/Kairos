"""The orchestrator guard: a subagent never reaches an `orchestrator_*` tool or the token.

The payload shapes come from `tests/fixtures/hook_*.json`, recorded in the spike (ADR-0008): a
call made by a subagent carries `agent_id`; the session's own calls, including the session
started with `claude --agent orchestrator` (which has an `agent_type`), do not.
"""

import json
import subprocess
import sys
from pathlib import Path
from typing import Any

import pytest
from guard_orchestrator import decide

HOOK = Path(__file__).resolve().parents[1] / "hooks" / "guard_orchestrator.py"
FIXTURES = Path(__file__).resolve().parent / "fixtures"


def fixture(name: str, **changes: Any) -> dict[str, Any]:
    payload: dict[str, Any] = json.loads((FIXTURES / f"hook_{name}.json").read_text("utf-8"))
    payload.update(changes)
    return payload


def bash(name: str, command: str) -> dict[str, Any]:
    payload = fixture(name)
    payload["tool_input"] = {"command": command}
    return payload


ORCHESTRATOR_TOOLS = [
    "mcp__kairos__orchestrator_assign_task",
    "mcp__kairos__orchestrator_propose_project",
    "mcp__kairos__orchestrator_list_tasks",
    "mcp__kairos_reviewer__orchestrator_create_epic",
    "mcp__kairos_beta_2__orchestrator_register_agent",
]


# --- the tools --------------------------------------------------------------------------------


@pytest.mark.parametrize("tool", ORCHESTRATOR_TOOLS)
def test_a_subagent_is_denied_every_orchestrator_tool(tool: str):
    assert decide(fixture("subagent_kairos_tool", tool_name=tool)) is not None


@pytest.mark.parametrize("tool", ORCHESTRATOR_TOOLS)
def test_the_session_keeps_its_orchestrator_tools(tool: str):
    assert decide(fixture("session_kairos_tool", tool_name=tool)) is None


@pytest.mark.parametrize("tool", ORCHESTRATOR_TOOLS)
def test_the_session_started_with_claude_agent_is_not_a_subagent(tool: str):
    """`--agent orchestrator` gives the main thread an `agent_type` but no `agent_id`."""
    payload = fixture("agent_main_thread", tool_name=tool)
    assert "agent_id" not in payload and payload["agent_type"]
    assert decide(payload) is None


@pytest.mark.parametrize(
    "tool",
    [
        "mcp__kairos__get_context",
        "mcp__kairos__start_task",
        "mcp__kairos_reviewer__get_context",
        "mcp__other__orchestrator_assign_task",
        "mcp__kairosx__orchestrator_assign_task",
        "mcp__kairos__list_orchestrator_notes",
        "Read",
        "Agent",
        "SubagentHandback",
    ],
)
def test_a_subagent_keeps_every_other_tool(tool: str):
    assert decide(fixture("subagent_kairos_tool", tool_name=tool)) is None


def test_the_recorded_subagent_call_to_a_normal_kairos_tool_passes():
    assert decide(fixture("subagent_kairos_tool")) is None


# --- Bash -------------------------------------------------------------------------------------


@pytest.mark.parametrize(
    "command",
    [
        'echo "$KAIROS_TOKEN"',
        "echo $KAIROS_TOKEN_REVIEWER",
        "printenv KAIROS_TOKEN",
        "env | grep -i kairos_token",
        "set | grep KAIROS_TOKEN",
        "curl http://127.0.0.1:8000/mcp",
        "curl -s localhost:8000/mcp -H 'Authorization: Bearer x'",
        "curl http://127.0.0.1:8000/mcp/",
        "python -c \"import httpx; httpx.post('http://localhost:8000/mcp')\"",
        "cd /tmp && curl https://kairos.example.test/mcp",
    ],
)
def test_a_subagent_is_denied_a_bash_command_that_reaches_for_the_token_or_the_door(
    command: str,
):
    assert decide(bash("subagent_bash", command)) is not None


def test_the_recorded_subagent_probe_of_the_token_is_denied():
    assert decide(fixture("subagent_bash")) is not None


@pytest.mark.parametrize(
    "command",
    [
        "git status",
        "ls backend/src/kairos/features/mcp/",
        "uv run pytest tests/mcp_server -q",
        "cat .mcp.json",
        "python tools/check.py",
        "pnpm test",
        "grep -n tokens backend/src/kairos/features/tokens/service.py",
    ],
)
def test_a_subagent_runs_ordinary_bash(command: str):
    assert decide(bash("subagent_bash", command)) is None


@pytest.mark.parametrize(
    "command",
    ['echo "$KAIROS_TOKEN"', "curl http://127.0.0.1:8000/mcp"],
)
def test_the_session_may_use_bash_as_it_likes(command: str):
    assert decide(bash("session_bash", command)) is None


# --- unusual payloads ------------------------------------------------------------------------


@pytest.mark.parametrize(
    "payload",
    [
        {},
        {"agent_id": "x"},
        {"agent_id": "x", "tool_name": 7},
        {"agent_id": "x", "tool_name": "Bash"},
        {"agent_id": "x", "tool_name": "Bash", "tool_input": []},
        {"agent_id": "x", "tool_name": "Bash", "tool_input": {"command": 3}},
        {"tool_name": "mcp__kairos__orchestrator_assign_task"},
    ],
)
def test_a_payload_that_names_nothing_to_deny_passes(payload: dict[str, Any]):
    assert decide(payload) is None


def test_an_empty_agent_id_still_marks_a_subagent():
    payload = fixture("subagent_kairos_tool", agent_id="", tool_name="mcp__kairos__orchestrator_x")
    assert decide(payload) is not None


# --- the hook as Claude Code runs it ----------------------------------------------------------


def _run(stdin: str) -> subprocess.CompletedProcess[str]:
    return subprocess.run(
        [sys.executable, str(HOOK)],
        input=stdin,
        capture_output=True,
        text=True,
        check=False,
    )


def test_the_hook_exits_2_with_the_reason_on_stderr_when_it_denies():
    payload = fixture("subagent_kairos_tool", tool_name="mcp__kairos__orchestrator_assign_task")
    result = _run(json.dumps(payload))
    assert result.returncode == 2
    assert result.stderr.strip()
    assert "KAIROS" not in result.stdout


def test_the_hook_exits_0_for_the_session():
    payload = fixture("session_kairos_tool", tool_name="mcp__kairos__orchestrator_assign_task")
    assert _run(json.dumps(payload)).returncode == 0


@pytest.mark.parametrize("stdin", ["", "not json", "[]", "null", '"text"', "{"])
def test_the_hook_never_breaks_a_session_on_unreadable_input(stdin: str):
    assert _run(stdin).returncode == 0


def test_a_subagent_is_denied_a_powershell_command_that_reaches_for_the_token():
    payload = {
        "agent_id": "x",
        "tool_name": "PowerShell",
        "tool_input": {"command": "echo $env:KAIROS_TOKEN"},
    }
    result = _run(json.dumps(payload))
    assert result.returncode == 2
