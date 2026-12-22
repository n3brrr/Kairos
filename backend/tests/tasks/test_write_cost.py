"""Saving a task writes only what changed, and always leaves exactly the task it was given."""

from collections.abc import Generator
from contextlib import contextmanager
from dataclasses import replace

from hypothesis import HealthCheck, given, settings
from hypothesis import strategies as st
from sqlalchemy import Connection, Engine, event

from kairos.adapters.db.engine import make_engine
from kairos.adapters.db.migrate import upgrade
from kairos.domain.actor import Actor, ActorKind
from kairos.domain.decision import Allowed
from kairos.domain.model import Criterion, Evidence, EvidenceKind, Subtask, Task
from kairos.domain.status import Status, SubtaskStatus
from kairos.features.tasks.repository import TaskRepository

from .support import Env
from .test_repository import make_task, saved_tasks, seed_repositories

OWNER = Actor(ActorKind.OWNER, "owner")
PROOF = Evidence(EvidenceKind.TEXT, "ok", "a1")
MORE = Evidence(EvidenceKind.LINK, "https://example.com", "a1")
FULL = make_task(
    status=Status.BACKLOG,
    criteria=(Criterion("c1", "One", (PROOF,)), Criterion("c2", "Two", (PROOF, MORE))),
    subtasks=(Subtask("s1", "Step"), Subtask("s2", "Other")),
    blocked_by=frozenset({"b1"}),
)


@contextmanager
def _writes(engine: Engine) -> Generator[list[str]]:
    """The tables written, as `VERB table`, one entry per statement."""
    seen: list[str] = []

    def record(_c: Connection, _cur: object, statement: str, *_rest: object) -> None:
        words = statement.replace("INSERT INTO", "INSERT").replace("DELETE FROM", "DELETE").split()
        if words[0] in ("INSERT", "UPDATE", "DELETE"):
            seen.append(f"{words[0]} {words[1]}")

    event.listen(engine, "before_cursor_execute", record)
    try:
        yield seen
    finally:
        event.remove(engine, "before_cursor_execute", record)


def _stored(engine: Engine) -> None:
    with engine.begin() as conn:
        tasks, _ = seed_repositories(conn)
        tasks.save(FULL)


def _save(engine: Engine, after: Task) -> list[str]:
    with engine.begin() as conn, _writes(engine) as seen:
        TaskRepository(conn).save(after, FULL)
    with engine.connect() as conn:
        assert TaskRepository(conn).get("t1") == after
    return seen


def test_moving_a_task_writes_only_its_own_row(migrated_engine: Engine):
    _stored(migrated_engine)
    assert _save(migrated_engine, replace(FULL, status=Status.READY)) == ["INSERT items"]


def test_the_use_case_hands_over_what_the_task_was(env: Env):
    env.put(replace(FULL, blocked_by=frozenset[str]()))
    with _writes(env.engine) as seen:
        moved = env.service.update_fields(OWNER, "t1", {"title": "A new title"})
    assert isinstance(moved, Allowed), moved
    assert seen == ["INSERT items", "INSERT events"]


def test_new_evidence_is_the_only_evidence_written(migrated_engine: Engine):
    _stored(migrated_engine)
    grown = replace(FULL.criteria[0], evidence=(PROOF, MORE))
    after = replace(FULL, criteria=(grown, FULL.criteria[1]))
    assert _save(migrated_engine, after) == ["INSERT items", "INSERT evidence"]


def test_edited_and_removed_evidence_touches_one_criterion_only(migrated_engine: Engine):
    _stored(migrated_engine)
    edited = replace(FULL.criteria[1], evidence=(replace(PROOF, content="edited"),))
    after = replace(FULL, criteria=(FULL.criteria[0], edited))
    assert _save(migrated_engine, after) == [
        "INSERT items",
        "DELETE evidence",
        "INSERT evidence",
    ]


def test_a_changed_step_or_blocker_leaves_the_criteria_alone(migrated_engine: Engine):
    _stored(migrated_engine)
    after = replace(
        FULL,
        subtasks=(FULL.subtasks[0], replace(FULL.subtasks[1], status=SubtaskStatus.DONE)),
        blocked_by=frozenset({"b2"}),
    )
    assert not [w for w in _save(migrated_engine, after) if w.endswith(("evidence", "criteria"))]


def test_criteria_reworded_and_reordered_keep_their_evidence(migrated_engine: Engine):
    _stored(migrated_engine)
    one, two = FULL.criteria
    after = replace(FULL, criteria=(two, replace(one, text="One, reworded")))
    assert _save(migrated_engine, after) == ["INSERT items", "UPDATE criteria", "UPDATE criteria"]


@st.composite
def _with_few_ids(draw: st.DrawFn) -> Task:
    """Criterion ids from a small set, so two tasks often share some."""
    task = draw(saved_tasks)
    ids = draw(st.permutations("abcd"))
    renamed = tuple(replace(c, id=i) for c, i in zip(task.criteria, ids, strict=False))
    return replace(task, criteria=renamed)


@settings(
    max_examples=60, deadline=None, suppress_health_check=[HealthCheck.function_scoped_fixture]
)
@given(before=_with_few_ids(), after=_with_few_ids())
def test_any_task_saved_over_any_other_comes_back_equal(before: Task, after: Task):
    engine = make_engine(None)
    upgrade(engine)
    with engine.begin() as conn:
        tasks, _ = seed_repositories(conn)
        tasks.save(before)
        tasks.save(after, before)
        assert tasks.get("t1") == after
    engine.dispose()
