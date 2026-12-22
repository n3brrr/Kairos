"""A move says which status the mover saw: if the task moved meanwhile, nothing happens."""

from dataclasses import replace
from itertools import product
from typing import cast

import pytest

from kairos.domain.actor import Actor, ActorKind
from kairos.domain.approval import decide_move_task
from kairos.domain.decision import Rejected, RejectionCode
from kairos.domain.gates import GateContext
from kairos.domain.model import Criterion, Task, TaskType
from kairos.domain.status import Status

OWNER = Actor(ActorKind.OWNER, "owner")
CLEAR = GateContext(TaskType("bug", frozenset()), frozenset(), frozenset())
TASK = Task(
    id="t1",
    title="T",
    type="bug",
    project_id="p1",
    created_by="owner",
    assignee="a1",
    criteria=(Criterion("c1", "works"),),
)
PAIRS = list(product(Status, Status))


def _move(status: Status, target: Status, expected: Status | None):
    task = replace(TASK, status=status)
    return decide_move_task(task, OWNER, target, CLEAR, None, reason="why", expected=expected)


@pytest.mark.parametrize(("status", "target"), PAIRS)
def test_expecting_the_status_the_task_has_changes_nothing(status: Status, target: Status):
    assert _move(status, target, status) == _move(status, target, None)


@pytest.mark.parametrize(("status", "target"), PAIRS)
def test_expecting_any_other_status_is_refused_before_anything_else(status: Status, target: Status):
    for seen in Status:
        if seen is status:
            continue
        refusal = _move(status, target, seen)
        assert isinstance(refusal, Rejected)
        assert refusal.code is RejectionCode.STALE
        assert refusal.message == f"The task is now in {status.value}; reload."
        assert refusal.gates == ()


def test_the_expected_status_is_compared_by_value():
    rebuilt = cast(Status, "ready")  # equal to `Status.READY`, but not the same object
    assert rebuilt is not Status.READY
    assert _move(Status.READY, Status.BACKLOG, rebuilt) == _move(Status.READY, Status.BACKLOG, None)
    refusal = _move(Status.BACKLOG, Status.READY, rebuilt)
    assert isinstance(refusal, Rejected) and refusal.code is RejectionCode.STALE
