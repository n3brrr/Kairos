"""Reads cost a fixed number of queries and never wait for a writer."""

from collections.abc import Generator
from contextlib import contextmanager
from datetime import UTC, datetime
from itertools import count, product
from pathlib import Path

import pytest
from sqlalchemy import Connection, Engine, event

from kairos.adapters.db.engine import make_engine
from kairos.domain.actor import Actor, ActorKind, AgentProfile
from kairos.domain.model import (
    Criterion,
    Evidence,
    EvidenceKind,
    Priority,
    Subtask,
    Task,
)
from kairos.domain.registry import Project
from kairos.domain.status import Status, SubtaskStatus
from kairos.features.access.service import AccessService
from kairos.features.auth.hasher import PasswordHasher
from kairos.features.auth.service import AuthService, LoggedIn
from kairos.features.registry.queries import RegistryQueries
from kairos.features.registry.repository import RegistryRepository
from kairos.features.registry.service import RegistryService
from kairos.features.tasks.queries import TaskQueries
from kairos.features.tasks.repository import TaskRepository
from kairos.features.tokens.service import Issued, TokenService

OWNER = Actor(ActorKind.OWNER, "owner")
STATUSES = (Status.PROPOSED, Status.BACKLOG, Status.READY, Status.DONE)
PRIORITIES = tuple(Priority)


def _task(n: int) -> Task:
    proof = Evidence(EvidenceKind.TEXT, f"proof {n}", "a1")
    return Task(
        id=f"t{n:02}",
        title=f"Task {n}",
        type="bug",
        project_id="p1",
        created_by="owner",
        status=STATUSES[n % len(STATUSES)],
        priority=PRIORITIES[n % len(PRIORITIES)],
        assignee="a1" if n % 3 else None,
        criteria=(
            Criterion("c2", f"second {n}", (proof, Evidence(EvidenceKind.TEXT, "more", "a1"))),
            Criterion("c1", f"first {n}"),
        ),
        subtasks=(
            Subtask("s2", "Two", SubtaskStatus.IN_PROGRESS),
            Subtask("s1", "One", SubtaskStatus.TODO),
        ),
        blocked_by=frozenset({f"t{n - 1:02}", "t00"}) if n > 1 else frozenset(),
    )


TASKS = [_task(n) for n in range(50)]


@pytest.fixture
def board(migrated_engine: Engine) -> Engine:
    with migrated_engine.begin() as conn:
        registry = RegistryRepository(conn)
        registry.save_agent(
            AgentProfile("a1", ActorKind.AGENT, frozenset({"bug"}), frozenset({"p1"}))
        )
        registry.save_project(Project("p1", "Kairos", "Development"))
        for task in TASKS:
            TaskRepository(conn).save(task)
    return migrated_engine


@contextmanager
def _selects(engine: Engine) -> Generator[list[str]]:
    seen: list[str] = []

    def record(_c: Connection, _cur: object, statement: str, *_rest: object) -> None:
        if statement.startswith("SELECT"):
            seen.append(statement)

    event.listen(engine, "before_cursor_execute", record)
    try:
        yield seen
    finally:
        event.remove(engine, "before_cursor_execute", record)


def test_listing_tasks_costs_the_same_however_many_there_are(board: Engine):
    with _selects(board) as seen:
        tasks = TaskQueries(board).list_tasks(OWNER)
    assert tasks == TASKS
    assert 0 < len(seen) <= 6


@pytest.mark.parametrize(
    ("status", "assignee", "by_priority"),
    list(product((None, *STATUSES, Status.IN_REVIEW), (None, "a1", "nobody"), (False, True))),
)
def test_every_filter_returns_whole_tasks_in_order(
    board: Engine, status: Status | None, assignee: str | None, by_priority: bool
):
    wanted = [
        task
        for task in TASKS
        if status in (None, task.status) and assignee in (None, task.assignee)
    ]
    if by_priority:
        wanted.sort(key=lambda task: PRIORITIES.index(task.priority))
    found = TaskQueries(board).list_tasks(
        OWNER, status=status, assignee=assignee, by_priority=by_priority
    )
    assert found == wanted


def test_reads_do_not_wait_for_an_open_write(board: Engine, tmp_path: Path):
    reader = make_engine(tmp_path / "kairos.db", busy_timeout_ms=50)
    clock = lambda: datetime(2026, 12, 22, tzinfo=UTC)  # noqa: E731
    new_id = lambda: "x" * 32  # noqa: E731
    with board.connect() as writer:
        TaskRepository(writer).save(_task(50))
        assert TaskQueries(reader).list_tasks(OWNER) == TASKS  # the last committed state
        assert TaskQueries(reader).get_task(OWNER, "t00") == TASKS[0]
        assert [p.id for p in RegistryQueries(reader).list_projects(OWNER)] == ["p1"]
        assert RegistryService(reader, clock, new_id).pending_project_proposals(OWNER) == []
        assert AccessService(reader, clock, new_id).pending(OWNER) == []
        writer.commit()
    assert len(TaskQueries(reader).list_tasks(OWNER)) == 51
    reader.dispose()


def test_checking_who_calls_does_not_wait_for_an_open_write(board: Engine, tmp_path: Path):
    now = datetime(2026, 12, 22, tzinfo=UTC)
    ids = (f"{n:032d}" for n in count())
    hasher = PasswordHasher(time_cost=1, memory_cost=8, parallelism=1)
    reader = make_engine(tmp_path / "kairos.db", busy_timeout_ms=50)
    auth = AuthService(reader, lambda: now, lambda: next(ids), hasher)
    tokens = TokenService(reader, lambda: now, lambda: next(ids))
    auth.create_owner("correct horse battery")
    login = auth.login("correct horse battery")
    issued = tokens.issue(OWNER, "a1")
    assert isinstance(login, LoggedIn) and isinstance(issued, Issued)
    assert tokens.authenticate(issued.secret) is not None  # the first use is written down
    with board.connect() as writer:
        TaskRepository(writer).save(_task(50))
        assert auth.owner_exists()
        assert auth.authenticate(login.session_token) is not None
        assert tokens.authenticate(issued.secret) is not None
        writer.rollback()
    reader.dispose()
