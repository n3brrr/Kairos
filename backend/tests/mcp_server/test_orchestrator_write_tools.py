"""What the orchestrator may do to the board, and what nobody reaches through a tool.

The session acts inside its own scope; a token issued with `--via` (a subagent) and an agent token
are refused by the domain every time, whatever the client says, and nothing is written.
"""

from typing import Any

import httpx2
import pytest
from fastapi import FastAPI
from sqlalchemy import text

from kairos.adapters.http.errors import Problem
from kairos.domain.actor import ActorKind, AgentProfile
from kairos.domain.decision import Rejected
from kairos.domain.registry import Project
from kairos.domain.status import Status
from kairos.features.history.verify import verify_chain

from .conftest import (
    ORIGIN,
    OWNER,
    PASSWORD,
    call,
    issue,
    make_task,
    register,
    revoke_all,
    tool_names,
)

WRITES: list[tuple[str, dict[str, Any]]] = [
    ("orchestrator_assign_task", {"task_id": "t2", "agent_id": "a1"}),
    ("orchestrator_unassign_task", {"task_id": "t2", "reason": "Re-plan"}),
    ("orchestrator_triage_task", {"task_id": "t3", "to": "backlog"}),
    ("orchestrator_add_dependency", {"task_id": "t2", "blocker_id": "t1"}),
    ("orchestrator_remove_dependency", {"task_id": "t2", "blocker_id": "t1"}),
    ("orchestrator_create_epic", {"id": "e1", "project_id": "p1", "title": "An epic"}),
    (
        "orchestrator_propose_project",
        {"id": "p9", "title": "New", "area": "Research", "summary": "Why", "files": ["a.md"]},
    ),
    (
        "orchestrator_propose_project_status",
        {"project_id": "p1", "status": "paused", "summary": "Why", "files": []},
    ),
    (
        "orchestrator_register_agent",
        {
            "id": "a9",
            "kind": "agent",
            "allowed_task_types": ["chore"],
            "allowed_project_ids": ["p1"],
            "queue_limit": 1,
        },
    ),
]


def _problem(result: Any) -> Problem:
    text_: str = result.content[0].text
    return Problem.model_validate_json(text_[text_.index("{") :])


def _events(app: FastAPI) -> int:
    with app.state.engine.connect() as conn:
        return conn.execute(text("SELECT count(*) FROM events")).scalar_one()


def _task(app: FastAPI, task_id: str) -> Any:
    return app.state.queries.get_task(OWNER, task_id)


def _setup(app: FastAPI) -> None:
    """Orchestrator `o1` (scope: chore in p1), agents `a1` (p1) and `a2` (p2 only), projects p1 and
    p2, ready tasks t1 and t2 in p1 (t2 assigned to a1) and a proposed task t3 written by a1."""
    register(app, "o1", ActorKind.ORCHESTRATOR, frozenset({"chore"}), frozenset({"p1"}), 3)
    register(app, "a1")
    register(app, "a2", ActorKind.AGENT, frozenset({"chore"}), frozenset({"p2"}))
    make_task(app, "t1")
    make_task(app, "t2", "a1")
    made = app.state.registry.create_project(OWNER, Project("p2", "Other", "Research"))
    assert not isinstance(made, Rejected), made


def _propose_t3(live: str, app: FastAPI) -> None:
    proposal = {"id": "t3", "title": "A proposal", "type": "chore", "project_id": "p1"}
    result = call(live, issue(app, "a1"), "propose_task", task=proposal)
    assert not result.is_error, result.content
    revoke_all(app)  # the tests issue their own tokens


def _in_review(app: FastAPI, task_id: str) -> None:
    make_task(app, task_id, "a1", Status.IN_PROGRESS)
    moved = app.state.tasks.move_task(OWNER, task_id, Status.IN_REVIEW, override_reason="a setup")
    assert not isinstance(moved, Rejected), moved


def _ready(live: str, app: FastAPI) -> str:
    _setup(app)
    _propose_t3(live, app)
    return issue(app, "o1")


def _ok(result: Any) -> dict[str, Any]:
    assert not result.is_error, result.content
    return result.structured_content


# --- the session, inside its scope --------------------------------------------------------


def test_the_session_assigns_and_unassigns_a_ready_task(live: str, app: FastAPI):
    o1 = _ready(live, app)
    assigned = _ok(call(live, o1, "orchestrator_assign_task", task_id="t1", agent_id="a1"))
    assert assigned["assignee"] == "a1"
    freed = _ok(call(live, o1, "orchestrator_unassign_task", task_id="t1", reason="Re-plan"))
    assert freed["assignee"] is None


def test_assign_outside_the_agents_scope_or_to_the_orchestrator_is_refused(live: str, app: FastAPI):
    o1 = _ready(live, app)
    outside = call(live, o1, "orchestrator_assign_task", task_id="t1", agent_id="a2")
    assert outside.is_error and _problem(outside).code == "out_of_scope"
    itself = call(live, o1, "orchestrator_assign_task", task_id="t1", agent_id="o1")
    assert itself.is_error and _problem(itself).code == "out_of_scope"
    assert _task(app, "t1").assignee is None


def test_the_session_triages_a_proposed_task(live: str, app: FastAPI):
    o1 = _ready(live, app)
    moved = _ok(call(live, o1, "orchestrator_triage_task", task_id="t3", to="backlog"))
    assert moved["status"] == "backlog"


@pytest.mark.parametrize(
    ("task_id", "to"),
    [
        ("t1", "cancelled"),
        ("t3", "cancelled"),
        ("t4", "done"),
        ("t4", "in_progress"),
    ],
)
def test_triage_cannot_cancel_or_approve_and_writes_nothing(
    live: str, app: FastAPI, task_id: str, to: str
):
    """The one tool that takes a target status must not reach what only the owner decides."""
    o1 = _ready(live, app)
    _in_review(app, "t4")
    before, status = _events(app), _task(app, task_id).status
    result = call(live, o1, "orchestrator_triage_task", task_id=task_id, to=to)
    assert result.is_error and _problem(result).code == "not_permitted", (task_id, to)
    assert _events(app) == before and _task(app, task_id).status is status


def test_triage_may_free_a_running_task(live: str, app: FastAPI):
    o1 = _ready(live, app)
    make_task(app, "t5", "a1", Status.IN_PROGRESS)
    freed = _ok(
        call(live, o1, "orchestrator_triage_task", task_id="t5", to="ready", reason="Re-plan")
    )
    assert freed["status"] == "ready" and freed["assignee"] is None


def test_the_session_adds_and_removes_a_dependency(live: str, app: FastAPI):
    o1 = _ready(live, app)
    _ok(call(live, o1, "orchestrator_add_dependency", task_id="t1", blocker_id="t2"))
    assert _task(app, "t1").blocked_by == {"t2"}
    cycle = call(live, o1, "orchestrator_add_dependency", task_id="t2", blocker_id="t1")
    assert cycle.is_error
    _ok(call(live, o1, "orchestrator_remove_dependency", task_id="t1", blocker_id="t2"))
    assert _task(app, "t1").blocked_by == frozenset()


def test_the_session_creates_an_epic_only_in_its_own_projects(live: str, app: FastAPI):
    o1 = _ready(live, app)
    epic = _ok(call(live, o1, "orchestrator_create_epic", id="e1", project_id="p1", title="Epic"))
    assert epic == {"id": "e1", "project_id": "p1", "title": "Epic"}
    outside = call(live, o1, "orchestrator_create_epic", id="e2", project_id="p2", title="Epic")
    assert outside.is_error and _problem(outside).code == "out_of_scope"


def test_the_session_registers_an_agent_profile_inside_its_scope_only(live: str, app: FastAPI):
    o1 = _ready(live, app)
    profile: dict[str, Any] = {
        "id": "a9",
        "kind": "agent",
        "allowed_task_types": ["chore"],
        "allowed_project_ids": ["p1"],
        "queue_limit": 1,
    }
    registered = _ok(call(live, o1, "orchestrator_register_agent", **profile))
    assert registered["id"] == "a9" and registered["kind"] == "agent"
    wider_profile: dict[str, Any] = {**profile, "id": "a8", "queue_limit": 9}
    wider = call(live, o1, "orchestrator_register_agent", **wider_profile)
    assert wider.is_error and _problem(wider).code == "out_of_scope"
    other_profile: dict[str, Any] = {**profile, "id": "a7", "kind": "orchestrator"}
    other = call(live, o1, "orchestrator_register_agent", **other_profile)
    assert other.is_error and _problem(other).code == "field_not_allowed"


@pytest.mark.parametrize("agent_id", ["owner", "system"])
def test_no_door_registers_a_reserved_id(live: str, app: FastAPI, agent_id: str):
    """The tool, the owner and the access door get the same refusal and register nothing."""
    o1 = _ready(live, app)
    before = _events(app)
    profile: dict[str, Any] = {
        "id": agent_id,
        "kind": "agent",
        "allowed_task_types": ["chore"],
        "allowed_project_ids": ["p1"],
        "queue_limit": 1,
    }
    by_tool = call(live, o1, "orchestrator_register_agent", **profile)
    assert by_tool.is_error
    by_owner = app.state.registry.register_agent(
        OWNER, AgentProfile(agent_id, ActorKind.AGENT, frozenset(), frozenset())
    )
    asked = app.state.access.request_enrolment(
        agent_id, ActorKind.AGENT, frozenset(), frozenset(), "a" * 64
    )
    assert isinstance(by_owner, Rejected) and by_owner == asked
    assert (_problem(by_tool).code, _problem(by_tool).message) == (by_owner.code, by_owner.message)
    assert _events(app) == before


# --- proposals reach the owner ------------------------------------------------------------


def test_a_project_proposal_made_over_mcp_is_decided_by_the_owner_over_rest(
    live: str, app: FastAPI
):
    o1 = _ready(live, app)
    proposed = _ok(
        call(
            live,
            o1,
            "orchestrator_propose_project",
            id="p9",
            title="New",
            area="Research",
            summary="Why it should open",
            files=["docs/plan.md"],
        )
    )
    assert proposed["requested_by"] == "o1" and proposed["via"] is None
    assert proposed["state"] == "pending" and proposed["files"] == ["docs/plan.md"]
    status = _ok(
        call(
            live,
            o1,
            "orchestrator_propose_project_status",
            project_id="p1",
            status="paused",
            summary="Nothing to do there",
            files=[],
        )
    )
    assert status["target_status"] == "paused" and status["via"] is None

    early = call(live, o1, "orchestrator_create_epic", id="e9", project_id="p9", title="Too soon")
    assert early.is_error

    with httpx2.Client(base_url=live, headers={"Origin": ORIGIN}) as owner:
        login = owner.post("/api/session", json={"password": PASSWORD})
        assert login.status_code == 200, login.text
        csrf = {"X-CSRF-Token": login.json()["csrf_token"]}
        listed = owner.get("/api/proposals").json()
        assert {p["project_id"] for p in listed} == {"p9", "p1"}
        resolved = owner.post(
            f"/api/proposals/{proposed['id']}/resolve", json={"approve": True}, headers=csrf
        )
        assert resolved.status_code == 200, resolved.text
        assert resolved.json()["state"] == "approved"
        projects = {p["id"] for p in owner.get("/api/projects").json()}
        assert "p9" in projects

    # Approving the project is what lets its proposer work in it.
    _ok(call(live, o1, "orchestrator_create_epic", id="e9", project_id="p9", title="First"))


# --- nobody else, and nothing beyond ------------------------------------------------------


def test_there_is_no_orchestrator_tool_to_approve_cancel_delete_or_resolve(live: str, app: FastAPI):
    o1 = _ready(live, app)
    named = [n for n in tool_names(live, o1) if n.startswith("orchestrator_")]
    assert named, "the session must see its tools"
    for forbidden in ("approve", "cancel", "delete", "resolve", "reject", "merge"):
        assert not [n for n in named if forbidden in n], forbidden


@pytest.mark.parametrize(("name", "arguments"), WRITES)
def test_an_orchestrator_token_with_via_is_refused_every_write(
    live: str, app: FastAPI, name: str, arguments: dict[str, Any]
):
    _ready(live, app)
    subagent = issue(app, "o1", "reviewer")
    before = _events(app)
    result = call(live, subagent, name, **arguments)
    assert result.is_error and _problem(result).code == "not_permitted", name
    assert _events(app) == before


@pytest.mark.parametrize(("name", "arguments"), WRITES)
def test_an_agent_token_is_refused_every_write(
    live: str, app: FastAPI, name: str, arguments: dict[str, Any]
):
    _ready(live, app)
    a1 = issue(app, "a1")
    before = _events(app)
    result = call(live, a1, name, **arguments)
    assert result.is_error and _problem(result).code == "not_permitted", name
    assert _events(app) == before


def test_a_client_that_claims_to_be_the_owner_changes_nothing(live: str, app: FastAPI):
    _ready(live, app)
    a1 = issue(app, "a1")
    lies = {"X-Kairos-Via": "", "X-Kairos-Kind": "orchestrator", "X-Actor-Id": "o1"}
    before = _events(app)
    result = call(live, a1, "orchestrator_assign_task", lies, task_id="t2", agent_id="a1")
    assert result.is_error and _problem(result).code == "not_permitted"
    assert _events(app) == before
    assert _task(app, "t2").status is Status.READY and _task(app, "t2").assignee == "a1"


def test_the_history_stays_whole_after_the_orchestrator_writes(live: str, app: FastAPI):
    o1 = _ready(live, app)
    _ok(call(live, o1, "orchestrator_assign_task", task_id="t1", agent_id="a1"))
    _ok(call(live, o1, "orchestrator_triage_task", task_id="t3", to="backlog"))
    with app.state.engine.connect() as conn:
        assert verify_chain(conn).ok
        actors = conn.execute(
            text(
                "SELECT DISTINCT actor_id FROM events WHERE type IN ('assigned', 'status_changed') "
                "AND entity_id IN ('t1', 't3') AND actor_id NOT IN ('a1', 'owner')"
            )
        ).all()
    assert {row[0] for row in actors} == {"o1"}
