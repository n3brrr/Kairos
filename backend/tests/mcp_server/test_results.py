"""How a refusal reaches an agent, and which tools an agent is shown."""

from pathlib import Path
from typing import Any

import pytest
from fastapi import FastAPI
from mcp.server.mcpserver import MCPServer

from kairos.adapters.http.errors import Problem
from kairos.config import Settings
from kairos.domain.actor import Actor, ActorKind
from kairos.domain.decision import GateCode, GateFailure, Rejected, RejectionCode
from kairos.features.auth.hasher import PasswordHasher
from kairos.features.mcp.results import refuse, unwrap, visible_tools
from kairos.main import create_app

from .conftest import call, issue, register, tool_names


def _test_tools(server: MCPServer) -> None:
    """Tools that exist only in these tests: one per behaviour the plumbing must get right."""

    @server.tool()
    def probe() -> str:
        return "ok"

    @server.tool()
    def orchestrator_probe() -> str:
        return "ok"

    @server.tool()
    def reject(code: str, with_gates: bool = False) -> str:
        gates = (GateFailure(GateCode.NO_CRITERIA, "No criteria."),) if with_gates else ()
        refuse(Rejected(RejectionCode(code), "Not allowed.", gates))

    @server.tool()
    def explode(argument: str) -> str:
        raise RuntimeError(f"boom with {argument}")


def _problem(result: Any) -> Problem:
    """The `Problem` JSON of a refusal. The SDK puts `Error executing tool <name>: ` before it."""
    text: str = result.content[0].text
    assert text.startswith("Error executing tool ")
    return Problem.model_validate_json(text[text.index("{") :])


@pytest.fixture
def app(tmp_path: Path) -> FastAPI:
    hasher = PasswordHasher(time_cost=1, memory_cost=8, parallelism=1)
    settings = Settings(data_dir=tmp_path / "data")
    return create_app(settings, hasher=hasher, extra_mcp_tools=_test_tools)


@pytest.mark.parametrize("code", list(RejectionCode))
def test_every_rejection_reaches_the_agent_as_a_readable_problem(
    live: str, app: FastAPI, code: RejectionCode
):
    register(app, "a1")
    result = call(live, issue(app, "a1"), "reject", code=code.value)
    assert result.is_error
    problem = _problem(result)
    assert problem.code == code.value and problem.message == "Not allowed."


def test_the_gates_that_failed_are_listed(live: str, app: FastAPI):
    register(app, "a1")
    result = call(live, issue(app, "a1"), "reject", code="gate_failed", with_gates=True)
    problem = _problem(result)
    assert [(g.code, g.message) for g in problem.gates] == [("no_criteria", "No criteria.")]


def test_an_unexpected_error_shows_neither_a_trace_nor_the_argument(live: str, app: FastAPI):
    register(app, "a1")
    result = call(live, issue(app, "a1"), "explode", argument="super-secret-value")
    text = result.content[0].text
    assert result.is_error
    assert "super-secret-value" not in text and "Traceback" not in text and "boom" not in text


def test_bad_arguments_are_a_tool_error_not_a_crash(live: str, app: FastAPI):
    register(app, "a1")
    secret = issue(app, "a1")
    assert call(live, secret, "reject", code=123).is_error  # the wrong type
    assert call(live, secret, "no_such_tool").is_error
    assert call(live, secret, "probe").is_error is False  # the session still works


def test_unwrap_returns_the_value_or_refuses():
    assert unwrap(5) == 5
    with pytest.raises(Exception, match="not_found"):
        unwrap(Rejected(RejectionCode.NOT_FOUND, "No such task."))


NAMES = ["get_task", "orchestrator_assign_task", "orchestrator_list_tasks"]


@pytest.mark.parametrize(
    ("actor", "shown"),
    [
        (Actor(ActorKind.ORCHESTRATOR, "o1"), NAMES),
        (Actor(ActorKind.ORCHESTRATOR, "o1", via="reviewer"), ["get_task"]),
        (Actor(ActorKind.AGENT, "a1"), ["get_task"]),
        (Actor(ActorKind.AGENT, "a1", via="helper"), ["get_task"]),
        (Actor(ActorKind.OWNER, "owner"), ["get_task"]),
        (Actor(ActorKind.SYSTEM, "system"), ["get_task"]),
    ],
)
def test_only_the_orchestrator_session_is_shown_the_orchestrator_tools(
    actor: Actor, shown: list[str]
):
    assert visible_tools(actor, NAMES) == shown


def test_tools_list_follows_the_kind_of_the_caller(live: str, app: FastAPI):
    register(app, "a1")
    register(app, "o1", ActorKind.ORCHESTRATOR)
    agent = tool_names(live, issue(app, "a1"))
    session = tool_names(live, issue(app, "o1"))
    subagent = tool_names(live, issue(app, "o1", "reviewer"))
    assert "orchestrator_probe" not in agent and "orchestrator_probe" not in subagent
    assert "orchestrator_probe" in session
    assert sorted(agent) == sorted(subagent)
    # The session has every tool an agent has, plus the `orchestrator_*` ones (the real reads too).
    assert sorted(n for n in session if not n.startswith("orchestrator_")) == sorted(agent)
    assert {"probe", "get_context"} <= set(agent)
