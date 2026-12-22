"""A write answers with a receipt and a list with summaries; `get_task` is the full read."""

from typing import Any

from fastapi import FastAPI

from kairos.domain.actor import ActorKind
from kairos.domain.decision import Rejected
from kairos.domain.model import Criterion, Subtask, Task
from kairos.domain.status import Status, SubtaskStatus

from .conftest import OWNER, call, issue, make_task, register

RECEIPT = {"id", "title", "status", "assignee"}
SUMMARY = {
    "id",
    "title",
    "type",
    "project_id",
    "parent_id",
    "status",
    "priority",
    "assignee",
    "blocked_by",
    "criteria_total",
    "criteria_with_evidence",
    "subtasks_total",
    "subtasks_open",
}


def _attach(live: str, token: str) -> Any:
    return call(
        live,
        token,
        "attach_evidence",
        task_id="t1",
        criterion_id="c1",
        kind="command_output",
        content="x" * 5000,
    )


def _size(result: Any) -> int:
    assert not result.is_error, result.content
    return sum(len(part.text) for part in result.content)


def _sizes(live: str, a1: str, o1: str) -> tuple[int, ...]:
    return (
        _size(call(live, a1, "comment_task", task_id="t1", text="y" * 5000)),
        _size(_attach(live, a1)),
        _size(call(live, a1, "get_context")),
        _size(call(live, a1, "list_my_tasks")),
        _size(call(live, o1, "orchestrator_list_tasks")),
    )


def test_what_a_task_holds_does_not_change_the_size_of_an_answer(live: str, app: FastAPI):
    register(app, "a1")
    register(app, "o1", ActorKind.ORCHESTRATOR)
    make_task(app, "t1", "a1", Status.IN_PROGRESS)
    a1, o1 = issue(app, "a1"), issue(app, "o1")
    _attach(live, a1)
    first = _sizes(live, a1, o1)
    app.state.tasks.update_fields(OWNER, "t1", {"description": "z" * 5000})
    for _ in range(8):
        _attach(live, a1)
    assert _sizes(live, a1, o1) == first
    assert max(first) < 2000
    full = call(live, a1, "get_task", task_id="t1").structured_content
    assert len(full["criteria"][0]["evidence"]) == 11  # nothing stored was cut
    assert all(len(e["content"]) == 5000 for e in full["criteria"][0]["evidence"])


def test_a_receipt_says_what_happened_and_starting_shows_the_whole_task(live: str, app: FastAPI):
    register(app, "a1")
    make_task(app, "t1", "a1")
    a1 = issue(app, "a1")
    started = call(live, a1, "start_task", task_id="t1").structured_content
    assert started["criteria"][0]["text"] == "It works"
    receipt = call(live, a1, "comment_task", task_id="t1", text="Halfway.").structured_content
    assert receipt == {
        "id": "t1",
        "title": "Task t1",
        "status": "in_progress",
        "assignee": "a1",
    }
    assert set(receipt) == RECEIPT


def test_a_summary_counts_the_evidence_and_the_open_steps(live: str, app: FastAPI):
    register(app, "a1")
    register(app, "o1", ActorKind.ORCHESTRATOR)
    make_task(app, "t0")
    draft = Task(
        id="t1",
        title="Mixed",
        type="chore",
        project_id="p1",
        created_by="owner",
        criteria=(Criterion("c1", "One"), Criterion("c2", "Two")),
        subtasks=tuple(Subtask(f"s{n}", "Step") for n in range(4)),
    )
    tasks = app.state.tasks
    assert not isinstance(tasks.create_task(OWNER, draft), Rejected)
    assert not isinstance(tasks.add_dependency(OWNER, "t1", "t0"), Rejected)
    tasks.move_task(OWNER, "t0", Status.CANCELLED, reason="A setup")
    tasks.move_task(OWNER, "t1", Status.READY)
    tasks.assign_task(OWNER, "t1", "a1")
    a1 = issue(app, "a1")
    call(live, a1, "start_task", task_id="t1")
    assert not _attach(live, a1).is_error
    tasks.move_subtask(OWNER, "t1", "s0", SubtaskStatus.CANCELLED, reason="Not needed")
    call(live, a1, "move_subtask", task_id="t1", subtask_id="s1", to="in_progress")
    call(live, a1, "move_subtask", task_id="t1", subtask_id="s1", to="in_review")
    tasks.move_subtask(OWNER, "t1", "s1", SubtaskStatus.DONE)
    call(live, a1, "move_subtask", task_id="t1", subtask_id="s2", to="in_progress")
    call(live, a1, "move_subtask", task_id="t1", subtask_id="s2", to="in_review")
    states = [s.status.value for s in app.state.queries.get_task(OWNER, "t1").subtasks]
    assert states == ["cancelled", "done", "in_review", "todo"]

    [mine] = call(live, a1, "list_my_tasks").structured_content["result"]
    assert set(mine) == SUMMARY
    assert (mine["criteria_total"], mine["criteria_with_evidence"]) == (2, 1)
    assert (mine["subtasks_total"], mine["subtasks_open"]) == (4, 1)  # what blocks review
    assert mine["blocked_by"] == ["t0"]
    assert call(live, a1, "get_context").structured_content["tasks"] == [mine]
    listed = call(live, issue(app, "o1"), "orchestrator_list_tasks", assignee="a1")
    assert listed.structured_content["result"] == [mine]
