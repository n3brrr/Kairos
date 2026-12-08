"""The demo seed: a believable board on a scratch folder, built only through the use cases."""

from datetime import date, timedelta
from pathlib import Path

import pytest
from demo.seed import DEMO_PASSWORD, main, seed
from sqlalchemy import text

from kairos.adapters.db.engine import make_engine
from kairos.adapters.runtime import system_clock, uuid_ids
from kairos.domain.actor import Actor, ActorKind
from kairos.domain.approval import RequestKind
from kairos.domain.decision import Rejected, RejectionCode
from kairos.domain.status import Status
from kairos.features.access.service import AccessService
from kairos.features.auth.hasher import PasswordHasher
from kairos.features.auth.repository import OWNER_ID
from kairos.features.auth.service import AuthService, LoggedIn
from kairos.features.history.verify import verify_chain
from kairos.features.registry.queries import RegistryQueries
from kairos.features.registry.service import RegistryService
from kairos.features.tasks.queries import TaskQueries
from kairos.features.tokens.service import TokenService

OWNER = Actor(ActorKind.OWNER, OWNER_ID)
FAST = PasswordHasher(time_cost=1, memory_cost=8, parallelism=1)


@pytest.fixture
def seeded(tmp_path: Path) -> Path:
    folder = tmp_path / "demo"
    assert seed(folder, hasher=FAST) == 0
    return folder


def _engine(folder: Path):
    return make_engine(folder / "kairos.db")


def test_the_owner_exists_and_the_documented_password_logs_in(seeded: Path):
    engine = _engine(seeded)
    auth = AuthService(engine, system_clock, uuid_ids, FAST)
    assert auth.owner_exists()
    assert DEMO_PASSWORD == "demo-password-123"
    assert isinstance(auth.login(DEMO_PASSWORD), LoggedIn)
    engine.dispose()


def test_it_has_two_projects_and_three_profiles(seeded: Path):
    engine = _engine(seeded)
    queries = RegistryQueries(engine)
    assert len(queries.list_projects(OWNER)) == 2
    kinds = sorted(profile.kind for profile in queries.list_agents(OWNER))
    assert kinds == [ActorKind.AGENT, ActorKind.AGENT, ActorKind.ORCHESTRATOR]
    engine.dispose()


def test_tasks_exist_in_every_status_and_some_are_blocked(seeded: Path):
    engine = _engine(seeded)
    tasks = TaskQueries(engine).list_tasks(OWNER)
    assert {task.status for task in tasks} == set(Status)
    assert len(tasks) >= 12
    assert sum(1 for task in tasks if task.blocked_by) == 2
    assert max(len(task.title) for task in tasks) > 150
    engine.dispose()


def test_the_backlog_has_a_task_that_cannot_go_to_ready_and_one_that_can(seeded: Path):
    engine = _engine(seeded)
    backlog = TaskQueries(engine).list_tasks(OWNER, status=Status.BACKLOG)
    assert any(not task.criteria for task in backlog)
    assert any(task.criteria for task in backlog)
    engine.dispose()


def test_there_are_two_pending_requests_and_one_pending_proposal(seeded: Path):
    engine = _engine(seeded)
    requests = TaskQueries(engine).pending_requests(OWNER)
    assert sorted(request.kind for request in requests) == [
        RequestKind.CANCELLATION,
        RequestKind.DELIVERY,
    ]
    proposals = RegistryService(engine, system_clock, uuid_ids).pending_project_proposals(OWNER)
    assert len(proposals) == 1
    engine.dispose()


def test_one_agent_waits_to_join(seeded: Path):
    engine = _engine(seeded)
    pending = AccessService(engine, system_clock, uuid_ids).pending(OWNER)
    assert not isinstance(pending, Rejected)
    assert [(r.agent_id, r.agent_kind) for r in pending] == [("builder", ActorKind.AGENT)]
    engine.dispose()


def test_the_delivery_was_submitted_by_the_agent_that_carries_the_task(seeded: Path):
    engine = _engine(seeded)
    queries = TaskQueries(engine)
    (delivery,) = [r for r in queries.pending_requests(OWNER) if r.kind is RequestKind.DELIVERY]
    assert delivery.requested_by == "a1"
    assert delivery.reason  # the delivery summary the agent wrote
    task = queries.get_task(OWNER, delivery.task_id)
    assert not isinstance(task, Rejected)
    assert task.assignee == "a1" and task.status is Status.IN_REVIEW
    assert all(criterion.evidence for criterion in task.criteria)
    engine.dispose()


def test_the_delivered_task_has_what_its_own_page_shows(seeded: Path):
    engine = _engine(seeded)
    queries = TaskQueries(engine)
    task = queries.get_task(OWNER, "t08")
    assert not isinstance(task, Rejected)
    assert task.start_date is not None and task.due_date is not None
    assert task.parent_id == "ui"
    assert [s.status.value for s in task.subtasks] == ["done", "in_review", "in_review"]
    kinds = {e.kind.value for c in task.criteria for e in c.evidence}
    assert kinds == {"text", "link", "command_output"}
    comments = queries.comments(OWNER, "t08")
    assert not isinstance(comments, Rejected)
    assert [c.author for c in comments] == ["owner", "a1"]
    engine.dispose()


def test_the_kairos_project_has_two_epics_with_tasks_under_them(seeded: Path):
    engine = _engine(seeded)
    queries = TaskQueries(engine)
    tasks = queries.list_tasks(OWNER)
    under = [task for task in tasks if task.parent_id in ("ui", "dogfood")]
    assert len(under) >= 4
    assert {task.parent_id for task in under} == {"ui", "dogfood"}
    assert all(task.project_id == "kairos" for task in under)
    with engine.connect() as conn:
        epics = conn.execute(
            text("SELECT id, parent_id, title FROM items WHERE kind = 'epic'")
        ).all()
    assert sorted(tuple(row) for row in epics) == [
        ("dogfood", "kairos", "Dogfood"),
        ("ui", "kairos", "Owner UI"),
    ]
    engine.dispose()


def test_done_holds_more_tasks_than_the_board_shows_at_once(seeded: Path):
    engine = _engine(seeded)
    assert len(TaskQueries(engine).list_tasks(OWNER, status=Status.DONE)) == 12
    engine.dispose()


def test_the_cancelled_task_says_why(seeded: Path):
    engine = _engine(seeded)
    history = TaskQueries(engine).task_history(OWNER, "t10")
    assert not isinstance(history, Rejected)
    (cancel,) = [record for record in history if record.payload.get("to") == "cancelled"]
    assert cancel.reason == "The UI keeps one icon set."
    engine.dispose()


def test_enough_tasks_carry_labels_to_show_them_on_the_cards(seeded: Path):
    engine = _engine(seeded)
    assert sum(1 for task in TaskQueries(engine).list_tasks(OWNER) if task.labels) >= 6
    engine.dispose()


def test_some_open_tasks_have_a_due_date_one_overdue_and_one_this_week(seeded: Path):
    engine = _engine(seeded)
    open_dates = [
        task.due_date
        for task in TaskQueries(engine).list_tasks(OWNER)
        if task.due_date and task.status not in (Status.DONE, Status.CANCELLED)
    ]
    today = date.today()
    assert any(day < today for day in open_dates)
    assert any(today <= day <= today + timedelta(days=7) for day in open_dates)
    engine.dispose()


def test_a_delivery_was_approved_today_and_a_gate_overridden(seeded: Path):
    engine = _engine(seeded)
    with engine.connect() as conn:
        types = set(conn.execute(text("SELECT type FROM events")).scalars())
    assert {"approval_resolved", "gate_overridden"} <= types
    engine.dispose()


def test_the_latest_activity_is_an_agents_not_only_the_owners(seeded: Path):
    engine = _engine(seeded)
    with engine.connect() as conn:
        newest = conn.execute(
            text(
                "SELECT type FROM events WHERE actor_kind = 'agent' OR type = 'gate_overridden'"
                " ORDER BY seq DESC LIMIT 3"
            )
        ).scalars()
        assert "evidence_attached" in set(newest)
    engine.dispose()


def test_two_ideas_wait_among_the_proposed_so_one_can_be_taken_on(seeded: Path):
    engine = _engine(seeded)
    assert len(TaskQueries(engine).list_tasks(OWNER, status=Status.PROPOSED)) == 2
    engine.dispose()


def test_the_event_chain_is_intact(seeded: Path):
    engine = _engine(seeded)
    with engine.connect() as conn:
        assert verify_chain(conn).ok
        assert conn.execute(text("SELECT count(*) FROM events")).scalar_one() > 20
    engine.dispose()


def test_a_folder_that_already_holds_a_database_is_refused_and_untouched(seeded: Path):
    before = (seeded / "kairos.db").read_bytes()
    assert seed(seeded, hasher=FAST) == 1
    assert (seeded / "kairos.db").read_bytes() == before


def test_a_folder_that_is_not_empty_is_refused_and_untouched(tmp_path: Path):
    folder = tmp_path / "busy"
    folder.mkdir()
    (folder / "notes.txt").write_text("mine", encoding="utf-8")
    assert seed(folder, hasher=FAST) == 1
    assert [entry.name for entry in folder.iterdir()] == ["notes.txt"]


def test_a_refused_step_says_the_folder_is_half_seeded(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
):
    def refuse(*_args: object, **_kwargs: object) -> Rejected:
        return Rejected(RejectionCode.NOT_PERMITTED, "No.")

    monkeypatch.setattr(RegistryService, "create_project", refuse)
    folder = tmp_path / "demo"
    with pytest.raises(SystemExit) as stopped:
        seed(folder, hasher=FAST)
    assert "not_permitted" in str(stopped.value)
    assert str(folder) in str(stopped.value)
    assert "delete" in str(stopped.value)


def test_main_prints_the_password_and_returns_the_exit_code(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
):
    assert main(["--data-dir", str(tmp_path / "d")], hasher=FAST) == 0
    assert DEMO_PASSWORD in capsys.readouterr().out
    assert main(["--data-dir", str(tmp_path / "d")], hasher=FAST) == 1


def test_a1_has_a_live_token_and_a2_a_revoked_one(seeded: Path):
    engine = _engine(seeded)
    try:
        tokens = TokenService(engine, system_clock, uuid_ids).list_tokens(OWNER)
    finally:
        engine.dispose()
    assert not isinstance(tokens, Rejected)
    assert sorted((t.agent_id, t.revoked_at is not None) for t in tokens) == [
        ("a1", False),
        ("a2", True),
    ]
