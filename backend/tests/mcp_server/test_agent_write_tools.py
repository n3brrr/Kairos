"""What an agent can do to the tasks it carries, and what it can never do."""

from typing import Any

import pytest
from fastapi import FastAPI
from sqlalchemy import text

from kairos.adapters.http.errors import Problem
from kairos.domain.model import Subtask
from kairos.domain.status import Status
from kairos.features.history.verify import verify_chain

from .conftest import OWNER, call, issue, make_task, register, tool_names

AGENT_TOOLS = {
    "get_context",
    "list_my_tasks",
    "get_task",
    "start_task",
    "release_task",
    "comment_task",
    "update_task",
    "attach_evidence",
    "submit_for_review",
    "propose_task",
    "request_cancellation",
    "add_subtask",
    "move_subtask",
    "request_access",
}


def _problem(result: Any) -> Problem:
    text_: str = result.content[0].text
    return Problem.model_validate_json(text_[text_.index("{") :])


def _setup(app: FastAPI) -> str:
    """Agents a1 and a2 with a ready task each (t1 for a1, t2 for a2); returns a1's token."""
    register(app, "a1")
    register(app, "a2")
    make_task(app, "t1", "a1")
    make_task(app, "t2", "a2")
    return issue(app, "a1")


def _events(app: FastAPI) -> int:
    with app.state.engine.connect() as conn:
        return conn.execute(text("SELECT count(*) FROM events")).scalar_one()


def _status(app: FastAPI, task_id: str) -> Status:
    task = app.state.queries.get_task(OWNER, task_id)
    return task.status


# --- a whole life ---------------------------------------------------------------------------


def test_an_agent_takes_a_task_from_ready_to_the_owners_review_and_it_is_all_attributed(
    live: str, app: FastAPI
):
    a1 = _setup(app)
    assert call(live, a1, "start_task", task_id="t1").structured_content["status"] == "in_progress"
    evidence = call(
        live,
        a1,
        "attach_evidence",
        task_id="t1",
        criterion_id="c1",
        kind="text",
        content="Tests pass.",
    )
    assert not evidence.is_error
    full = call(live, a1, "get_task", task_id="t1").structured_content
    assert full["criteria"][0]["evidence"][0]["added_by"] == "a1"
    submitted = call(live, a1, "submit_for_review", task_id="t1", summary="Done, see the tests.")
    assert submitted.structured_content["status"] == "in_review"
    assert app.state.queries.get_task(OWNER, "t1").delivery_summary == "Done, see the tests."
    assert [r.task_id for r in app.state.queries.pending_requests(OWNER)] == ["t1"]

    approved = app.state.tasks.resolve_request(OWNER, "t1", True, None)
    assert approved.task.status is Status.DONE
    with app.state.engine.connect() as conn:
        assert verify_chain(conn).ok
        actors = conn.execute(
            text(
                "SELECT DISTINCT actor_id FROM events WHERE entity_id = 't1' AND type IN "
                "('status_changed', 'evidence_attached', 'fields_updated')"
            )
        ).all()
    assert {row[0] for row in actors} == {"a1", "owner"}


def test_an_agent_comments_and_edits_what_it_may_and_nothing_else(live: str, app: FastAPI):
    a1 = _setup(app)
    call(live, a1, "start_task", task_id="t1")
    assert not call(live, a1, "comment_task", task_id="t1", text="Halfway.").is_error
    notes = call(live, a1, "update_task", task_id="t1", working_notes="Check the cache.")
    assert not notes.is_error
    assert app.state.queries.get_task(OWNER, "t1").working_notes == "Check the cache."
    refused = call(live, a1, "update_task", task_id="t1", title="A new title")
    assert refused.is_error and _problem(refused).code == "field_not_allowed"
    nothing = call(live, a1, "update_task", task_id="t1")
    assert nothing.is_error


def test_an_agent_releases_a_task_it_cannot_finish_with_a_reason(live: str, app: FastAPI):
    a1 = _setup(app)
    call(live, a1, "start_task", task_id="t1")
    released = call(live, a1, "release_task", task_id="t1", reason="Blocked by the API change.")
    assert released.structured_content["status"] == "ready"
    assert released.structured_content["assignee"] is None
    assert call(live, a1, "list_my_tasks").structured_content["result"] == []


def test_an_agent_asks_to_cancel_and_the_owner_sees_the_request(live: str, app: FastAPI):
    a1 = _setup(app)
    result = call(live, a1, "request_cancellation", task_id="t1", reason="No longer needed.")
    assert not result.is_error and result.structured_content["status"] == "ready"
    pending = app.state.queries.pending_requests(OWNER)
    assert [(r.task_id, r.kind.value, r.reason) for r in pending] == [
        ("t1", "cancellation", "No longer needed.")
    ]
    again = call(live, a1, "request_cancellation", task_id="t1", reason="Still not needed.")
    assert again.is_error and _problem(again).code == "duplicate_request"


# --- proposals and subtasks -----------------------------------------------------------------


def test_an_agent_proposes_a_task_inside_its_scope_and_not_outside_it(live: str, app: FastAPI):
    a1 = _setup(app)
    proposal = {"title": "Write the cache docs", "type": "chore", "project_id": "p1"}
    proposed = call(live, a1, "propose_task", task=proposal)
    assert proposed.structured_content["status"] == "proposed"
    task_id = proposed.structured_content["id"]
    assert len(task_id) >= 16  # the server made the id
    assert app.state.queries.get_task(OWNER, task_id).created_by == "a1"
    outside = call(live, a1, "propose_task", task={**proposal, "type": "feature"})
    assert outside.is_error and _problem(outside).code == "out_of_scope"


def test_a_proposal_may_not_carry_what_the_server_decides(live: str, app: FastAPI):
    a1 = _setup(app)
    base = {"title": "Docs", "type": "chore", "project_id": "p1"}
    for field in ("created_by", "status", "assignee", "via"):
        assert call(live, a1, "propose_task", task={**base, field: "x"}).is_error


def test_an_agent_adds_subtasks_inside_its_own_proposal_and_moves_them_while_working(
    live: str, app: FastAPI
):
    a1 = _setup(app)
    proposal = call(
        live, a1, "propose_task", task={"title": "Docs", "type": "chore", "project_id": "p1"}
    )
    drafted = call(
        live,
        a1,
        "add_subtask",
        task_id=proposal.structured_content["id"],
        subtask_id="s1",
        title="Outline",
    )
    assert not drafted.is_error
    draft = app.state.queries.get_task(OWNER, proposal.structured_content["id"])
    assert [s.id for s in draft.subtasks] == ["s1"]
    elsewhere = call(
        live, a1, "add_subtask", task_id="t1", subtask_id="s2", title="Not mine to add"
    )
    assert elsewhere.is_error and _problem(elsewhere).code == "not_permitted"

    app.state.tasks.add_subtask(OWNER, "t1", Subtask("s9", "Step"))
    call(live, a1, "start_task", task_id="t1")
    moved = call(live, a1, "move_subtask", task_id="t1", subtask_id="s9", to="in_progress")
    assert not moved.is_error
    step = app.state.queries.get_task(OWNER, "t1").subtasks[0]
    assert step.status.value == "in_progress"
    closed = call(live, a1, "move_subtask", task_id="t1", subtask_id="s9", to="done")
    assert closed.is_error and _problem(closed).code == "not_permitted"  # only the owner closes


# --- what the domain refuses, as the agent reads it -----------------------------------------


def test_a_task_that_is_not_the_agents_is_not_found_whatever_it_tries(live: str, app: FastAPI):
    a1 = _setup(app)
    before = _events(app)
    attempts: list[tuple[str, dict[str, Any]]] = [
        ("start_task", {}),
        ("comment_task", {"text": "hello"}),
        ("update_task", {"working_notes": "x"}),
        ("release_task", {"reason": "mine now"}),
        ("request_cancellation", {"reason": "no"}),
        ("submit_for_review", {"summary": "done"}),
    ]
    for tool, args in attempts:
        result = call(live, a1, tool, task_id="t2", **args)
        assert result.is_error and _problem(result).code == "not_found", tool
    assert _events(app) == before
    assert _status(app, "t2") is Status.READY


def test_a_second_task_cannot_be_started_while_one_runs_and_the_gates_are_listed(
    live: str, app: FastAPI
):
    a1 = _setup(app)
    make_task(app, "t3", "a1")
    call(live, a1, "start_task", task_id="t1")
    result = call(live, a1, "start_task", task_id="t3")
    problem = _problem(result)
    assert result.is_error and problem.code == "gate_failed"
    assert [g.code for g in problem.gates] == ["agent_busy"]
    assert _status(app, "t3") is Status.READY


def test_submitting_without_evidence_is_refused_with_its_gates_and_keeps_the_summary(
    live: str, app: FastAPI
):
    a1 = _setup(app)
    call(live, a1, "start_task", task_id="t1")
    result = call(live, a1, "submit_for_review", task_id="t1", summary="Looks done.")
    problem = _problem(result)
    assert result.is_error and problem.code == "gate_failed"
    assert [g.code for g in problem.gates] == ["criteria_without_evidence"]
    task = call(live, a1, "get_task", task_id="t1").structured_content
    assert task["status"] == "in_progress" and task["delivery_summary"] == "Looks done."


def test_an_agent_has_no_tool_to_approve_cancel_delete_or_resolve(live: str, app: FastAPI):
    a1 = _setup(app)
    names = set(tool_names(live, a1))
    assert names == AGENT_TOOLS
    forbidden = ("approve", "delete", "resolve", "reject", "cancel_", "register", "assign", "token")
    assert not [n for n in names if any(word in n for word in forbidden)]


@pytest.mark.parametrize(
    ("tool", "args"),
    [
        ("comment_task", {"task_id": "t1", "text": "bad\x00text"}),
        ("comment_task", {"task_id": "t1", "text": "   "}),
        ("update_task", {"task_id": "t1", "working_notes": "bad\x00"}),
        ("attach_evidence", {"task_id": "t1", "criterion_id": "c1", "kind": "text", "content": ""}),
        (
            "attach_evidence",
            {"task_id": "t1", "criterion_id": "a/b", "kind": "text", "content": "x"},
        ),
        (
            "attach_evidence",
            {"task_id": "t1", "criterion_id": "c1", "kind": "audio", "content": "x"},
        ),
        ("release_task", {"task_id": "t1", "reason": ""}),
        ("add_subtask", {"task_id": "t1", "subtask_id": "bad id", "title": "x"}),
        ("move_subtask", {"task_id": "t1", "subtask_id": "s1", "to": "flying"}),
        ("propose_task", {"task": {"title": "", "type": "chore", "project_id": "p1"}}),
    ],
)
def test_hostile_input_is_a_tool_error_and_writes_nothing(
    live: str, app: FastAPI, tool: str, args: dict[str, Any]
):
    a1 = _setup(app)
    call(live, a1, "start_task", task_id="t1")
    before = _events(app)
    assert call(live, a1, tool, **args).is_error
    assert _events(app) == before
    assert not call(live, a1, "get_task", task_id="t1").is_error  # the session goes on


def test_an_agent_asks_for_more_and_the_owner_finds_it_waiting(live: str, app: FastAPI):
    a1 = _setup(app)
    result = call(live, a1, "request_access", task_types=["bug"], project_ids=[])
    assert not result.is_error, result.content
    assert "token_hash" not in result.content[0].text
    waiting = app.state.access.pending(OWNER)
    assert [(r.agent_id, r.task_types) for r in waiting] == [("a1", frozenset({"bug"}))]


def test_a_subagent_token_cannot_ask_for_more(live: str, app: FastAPI):
    _setup(app)
    via = issue(app, "a1", "sub")
    before = _events(app)
    result = call(live, via, "request_access", task_types=["bug"], project_ids=[])
    assert result.is_error
    assert _problem(result).code == "not_permitted"
    assert _events(app) == before
