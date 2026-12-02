"""What the orchestrator reads: every task, profile and project, and its own proposals.

The tools only translate the same queries REST uses with the caller's `Actor`; what each caller
sees is the domain's visibility rule, so an agent that calls a hidden `orchestrator_*` tool by
name gets what it could already read and nothing more.
"""

from typing import Any

from fastapi import FastAPI

from kairos.domain.actor import Actor, ActorKind
from kairos.domain.decision import Rejected
from kairos.domain.registry import Project
from kairos.domain.status import Status

from .conftest import OWNER, call, issue, make_task, register, tool_names

ORCHESTRATOR_READS = [
    "orchestrator_list_tasks",
    "orchestrator_list_agents",
    "orchestrator_list_projects",
    "orchestrator_list_proposals",
]


def _setup(app: FastAPI) -> None:
    """Orchestrator `o1`, agents `a1` and `a2`, tasks `t1` (a1), `t2` (a2), `t3` (nobody)."""
    register(app, "o1", ActorKind.ORCHESTRATOR, frozenset(), frozenset())
    register(app, "a1")
    register(app, "a2")
    make_task(app, "t1", "a1", Status.IN_PROGRESS)
    make_task(app, "t2", "a2")
    make_task(app, "t3")
    made = app.state.registry.create_project(OWNER, Project("p2", "Other", "Research"))
    assert not isinstance(made, Rejected), made


def _propose(app: FastAPI) -> None:
    proposed = app.state.registry.propose_open_project(
        Actor(ActorKind.ORCHESTRATOR, "o1"), Project("p3", "New", "Research"), "Why", ("a.md",)
    )
    assert not isinstance(proposed, Rejected), proposed


def _items(result: Any) -> list[dict[str, Any]]:
    assert not result.is_error, result.content
    return result.structured_content["result"]


def _ids(result: Any) -> set[str]:
    return {item["id"] for item in _items(result)}


def test_the_orchestrator_session_sees_every_task(live: str, app: FastAPI):
    _setup(app)
    o1 = issue(app, "o1")
    assert _ids(call(live, o1, "orchestrator_list_tasks")) == {"t1", "t2", "t3"}


def test_orchestrator_list_tasks_filters_by_status_and_assignee(live: str, app: FastAPI):
    _setup(app)
    o1 = issue(app, "o1")
    running = call(live, o1, "orchestrator_list_tasks", status="in_progress")
    assert _ids(running) == {"t1"}
    assert _ids(call(live, o1, "orchestrator_list_tasks", assignee="a2")) == {"t2"}
    both = call(live, o1, "orchestrator_list_tasks", status="ready", assignee="a1")
    assert _ids(both) == set()


def test_the_orchestrator_sees_every_profile_and_project(live: str, app: FastAPI):
    _setup(app)
    o1 = issue(app, "o1")
    assert _ids(call(live, o1, "orchestrator_list_agents")) == {"o1", "a1", "a2"}
    assert _ids(call(live, o1, "orchestrator_list_projects")) == {"p1", "p2"}


def test_the_orchestrator_sees_its_pending_proposals(live: str, app: FastAPI):
    _setup(app)
    _propose(app)
    proposals = _items(call(live, issue(app, "o1"), "orchestrator_list_proposals"))
    assert [(p["project_id"], p["state"], p["requested_by"]) for p in proposals] == [
        ("p3", "pending", "o1")
    ]


def test_no_orchestrator_read_shows_a_token_or_a_hash(live: str, app: FastAPI):
    _setup(app)
    _propose(app)
    o1 = issue(app, "o1")
    for name in ORCHESTRATOR_READS:
        text = call(live, o1, name).content[0].text.lower()
        assert o1 not in text and "kai_" not in text and "hash" not in text, name
        assert "secret" not in text and "token" not in text, name


def test_an_orchestrator_token_with_via_reads_what_its_session_reads(live: str, app: FastAPI):
    _setup(app)
    session, subagent = issue(app, "o1"), issue(app, "o1", "reviewer")
    for name in ("orchestrator_list_tasks", "orchestrator_list_agents"):
        assert _ids(call(live, subagent, name)) == _ids(call(live, session, name)), name
    assert _ids(call(live, subagent, "orchestrator_list_projects")) == {"p1", "p2"}


def test_a_subagent_does_not_see_the_sessions_pending_proposals(live: str, app: FastAPI):
    """The safe side, settled in slice 4 part A: `visible_proposals` hides them from `via`."""
    _setup(app)
    _propose(app)
    assert _items(call(live, issue(app, "o1", "reviewer"), "orchestrator_list_proposals")) == []


def test_an_agent_that_calls_an_orchestrator_read_by_name_reads_only_its_own_view(
    live: str, app: FastAPI
):
    _setup(app)
    _propose(app)
    a1 = issue(app, "a1")
    assert _ids(call(live, a1, "orchestrator_list_tasks")) == {"t1"}
    assert _ids(call(live, a1, "orchestrator_list_agents")) == {"a1"}
    assert _ids(call(live, a1, "orchestrator_list_projects")) == {"p1"}
    assert _items(call(live, a1, "orchestrator_list_proposals")) == []


def test_tools_list_shows_the_orchestrator_reads_only_to_the_session(live: str, app: FastAPI):
    _setup(app)
    shown = tool_names(live, issue(app, "o1"))
    assert all(name in shown for name in ORCHESTRATOR_READS)
    for hidden in (issue(app, "a1"), issue(app, "o1", "reviewer")):
        assert not [n for n in tool_names(live, hidden) if n.startswith("orchestrator_")]
