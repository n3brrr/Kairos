"""The database refuses what the domain already refuses (defense in depth, ADR-0002)."""

import pytest
from sqlalchemy import Connection, text
from sqlalchemy.exc import IntegrityError

GENESIS = "0" * 64


def _agent(conn: Connection, agent_id: str = "a1") -> None:
    conn.execute(
        text(
            "INSERT INTO agents (id, kind, allowed_task_types, allowed_project_ids, queue_limit)"
            " VALUES (:id, 'agent', '[]', '[]', 3)"
        ),
        {"id": agent_id},
    )


def _project(conn: Connection, project_id: str = "p1") -> None:
    conn.execute(
        text(
            "INSERT INTO items (id, kind, title, status, area)"
            " VALUES (:id, 'project', 'P', 'active', 'Development')"
        ),
        {"id": project_id},
    )


def _task(
    conn: Connection,
    task_id: str,
    status: str = "ready",
    assignee: str | None = None,
    project: str | None = "p1",
) -> None:
    conn.execute(
        text(
            "INSERT INTO items (id, kind, title, status, project_id, type, priority, created_by,"
            " assignee_id) VALUES (:id, 'task', 'T', :status, :project, 'bug', 'P2', 'owner',"
            " :assignee)"
        ),
        {"id": task_id, "status": status, "project": project, "assignee": assignee},
    )


@pytest.fixture
def base(conn: Connection) -> Connection:
    _agent(conn, "a1")
    _agent(conn, "a2")
    _project(conn)
    return conn


def test_two_in_progress_tasks_for_one_agent_are_refused(base: Connection):
    _task(base, "t1", "in_progress", "a1")
    with pytest.raises(IntegrityError, match="UNIQUE"):
        _task(base, "t2", "in_progress", "a1")


def test_a_second_task_may_wait_in_the_queue_or_belong_to_another_agent(base: Connection):
    _task(base, "t1", "in_progress", "a1")
    _task(base, "t2", "ready", "a1")
    _task(base, "t3", "in_progress", "a2")
    _task(base, "t4", "in_review", "a1")


def test_starting_a_second_task_through_an_update_is_refused(base: Connection):
    _task(base, "t1", "in_progress", "a1")
    _task(base, "t2", "ready", "a1")
    with pytest.raises(IntegrityError, match="UNIQUE"):
        base.execute(text("UPDATE items SET status = 'in_progress' WHERE id = 't2'"))


def _request(conn: Connection, task_id: str, state: str, kind: str = "delivery") -> None:
    conn.execute(
        text(
            "INSERT INTO approval_requests (task_id, kind, requested_by, reason, state)"
            " VALUES (:task, :kind, 'a1', 'because', :state)"
        ),
        {"task": task_id, "kind": kind, "state": state},
    )


def test_two_pending_requests_for_one_task_are_refused(base: Connection):
    _task(base, "t1")
    _request(base, "t1", "pending")
    with pytest.raises(IntegrityError, match="UNIQUE"):
        _request(base, "t1", "pending", "cancellation")


def test_resolved_requests_pile_up_next_to_one_pending_request(base: Connection):
    _task(base, "t1")
    _request(base, "t1", "approved")
    _request(base, "t1", "rejected")
    _request(base, "t1", "pending")


def test_an_unknown_task_status_is_refused(base: Connection):
    with pytest.raises(IntegrityError, match="CHECK"):
        _task(base, "t1", "doing")


def test_a_task_needs_a_project(base: Connection):
    with pytest.raises(IntegrityError, match="CHECK"):
        _task(base, "t1", project=None)


def test_a_task_needs_an_existing_project_and_agent(base: Connection):
    with pytest.raises(IntegrityError, match="FOREIGN KEY"):
        _task(base, "t1", project="missing")
    with pytest.raises(IntegrityError, match="FOREIGN KEY"):
        _task(base, "t2", assignee="ghost")


def test_a_subtask_status_is_not_a_task_status(base: Connection):
    _task(base, "t1")
    with pytest.raises(IntegrityError, match="CHECK"):
        base.execute(
            text(
                "INSERT INTO items (id, kind, title, status, parent_id)"
                " VALUES ('s1', 'subtask', 'S', 'ready', 't1')"
            )
        )
    base.execute(
        text(
            "INSERT INTO items (id, kind, title, status, parent_id)"
            " VALUES ('s2', 'subtask', 'S', 'in_review', 't1')"
        )
    )


def test_an_epic_has_no_stored_status_and_no_task_fields(base: Connection):
    with pytest.raises(IntegrityError, match="CHECK"):
        base.execute(
            text(
                "INSERT INTO items (id, kind, title, status, parent_id)"
                " VALUES ('e1', 'epic', 'E', 'active', 'p1')"
            )
        )
    with pytest.raises(IntegrityError, match="CHECK"):
        base.execute(
            text(
                "INSERT INTO items (id, kind, title, parent_id, type)"
                " VALUES ('e2', 'epic', 'E', 'p1', 'bug')"
            )
        )
    base.execute(
        text("INSERT INTO items (id, kind, title, parent_id) VALUES ('e3', 'epic', 'E', 'p1')")
    )


def test_a_project_needs_an_area(base: Connection):
    with pytest.raises(IntegrityError, match="CHECK"):
        base.execute(
            text(
                "INSERT INTO items (id, kind, title, status)"
                " VALUES ('p2', 'project', 'P', 'active')"
            )
        )


def test_a_task_cannot_block_itself(base: Connection):
    _task(base, "t1")
    with pytest.raises(IntegrityError, match="CHECK"):
        base.execute(text("INSERT INTO dependencies (task_id, blocker_id) VALUES ('t1', 't1')"))


def _event(conn: Connection, event_id: str, prev_hash: str, hash_: str) -> None:
    conn.execute(
        text(
            "INSERT INTO events (id, at, actor_kind, actor_id, via, entity_id, type, payload,"
            " reason, prev_hash, hash) VALUES (:id, '2026-11-26T10:00:00+00:00', 'owner', 'owner',"
            " NULL, 't1', 'item_created', '{}', NULL, :prev, :hash)"
        ),
        {"id": event_id, "prev": prev_hash, "hash": hash_},
    )


def test_events_form_a_chain_and_refuse_an_update_or_a_delete(conn: Connection):
    _event(conn, "e1", GENESIS, "1" * 64)
    _event(conn, "e2", "1" * 64, "2" * 64)
    with pytest.raises(IntegrityError, match="events is append-only"):
        conn.execute(text("UPDATE events SET reason = 'x' WHERE id = 'e1'"))
    with pytest.raises(IntegrityError, match="events is append-only"):
        conn.execute(text("DELETE FROM events WHERE id = 'e1'"))


def test_an_event_that_does_not_continue_the_chain_is_refused(conn: Connection):
    with pytest.raises(IntegrityError, match="chain"):
        _event(conn, "e1", "f" * 64, "1" * 64)  # the first event must start from the genesis
    _event(conn, "e1", GENESIS, "1" * 64)
    with pytest.raises(IntegrityError, match="chain"):
        _event(conn, "e2", GENESIS, "2" * 64)  # must continue from the last hash


def _proposal(
    conn: Connection,
    project_id: str = "p9",
    kind: str = "open_project",
    state: str = "pending",
    title: str | None = "Garden",
    area: str | None = "Personal",
    target: str | None = None,
) -> None:
    conn.execute(
        text(
            "INSERT INTO project_proposals (project_id, kind, requested_by, summary, files,"
            " title, area, target_status, state) VALUES (:project_id, :kind, 'o1', 'Why', '[]',"
            " :title, :area, :target, :state)"
        ),
        {
            "project_id": project_id,
            "kind": kind,
            "state": state,
            "title": title,
            "area": area,
            "target": target,
        },
    )


def test_a_proposal_may_name_a_project_that_does_not_exist_yet(conn: Connection):
    _proposal(conn)
    _proposal(conn, project_id="p1", kind="change_status", title=None, area=None, target="paused")


def test_only_one_proposal_is_pending_per_project_but_resolved_ones_do_not_count(
    conn: Connection,
):
    _proposal(conn, state="rejected")
    _proposal(conn, state="approved")
    _proposal(conn)
    with pytest.raises(IntegrityError):
        _proposal(conn)
    conn.rollback()


@pytest.mark.parametrize(
    "bad",
    [
        {"kind": "delete_project"},
        {"state": "withdrawn"},
        {"title": None},
        {"area": None},
        {"target": "paused"},
        {"kind": "change_status", "title": "Garden", "area": None, "target": "paused"},
        {"kind": "change_status", "title": None, "area": None, "target": None},
        {"kind": "change_status", "title": None, "area": None, "target": "deleted"},
    ],
)
def test_a_proposal_must_match_its_kind(conn: Connection, bad: dict[str, str | None]):
    with pytest.raises(IntegrityError):
        _proposal(conn, **bad)  # type: ignore[arg-type]
    conn.rollback()


def _owner(conn: Connection, owner_id: str = "owner", failed: int = 0) -> None:
    conn.execute(
        text(
            "INSERT INTO owner (id, password_hash, created_at, password_changed_at,"
            " failed_attempts) VALUES (:id, 'hash', '2026-11-30T10:00:00+00:00',"
            " '2026-11-30T10:00:00+00:00', :failed)"
        ),
        {"id": owner_id, "failed": failed},
    )


def test_there_is_at_most_one_owner_and_it_is_called_owner(conn: Connection):
    _owner(conn)
    with pytest.raises(IntegrityError):
        _owner(conn)
    conn.rollback()
    with pytest.raises(IntegrityError):
        _owner(conn, owner_id="someone")
    conn.rollback()


def test_the_failure_counter_cannot_go_negative(conn: Connection):
    with pytest.raises(IntegrityError):
        _owner(conn, failed=-1)
    conn.rollback()


def test_a_session_is_stored_by_the_hash_of_its_id(conn: Connection):
    insert = text(
        "INSERT INTO sessions (id_hash, created_at, last_seen_at)"
        " VALUES (:id, '2026-11-30T10:00:00+00:00', '2026-11-30T10:00:00+00:00')"
    )
    conn.execute(insert, {"id": "h1"})
    with pytest.raises(IntegrityError):
        conn.execute(insert, {"id": "h1"})
    conn.rollback()


# --- agent tokens ----------------------------------------------------------------------------


def _token(
    conn: Connection,
    token_id: str,
    agent: str = "a1",
    via: str | None = None,
    revoked: str | None = None,
    token_hash: str | None = None,
) -> None:
    conn.execute(
        text(
            "INSERT INTO agent_tokens (id, agent_id, via, token_hash, created_at, revoked_at)"
            " VALUES (:id, :agent, :via, :hash, '2026-12-01T12:00:00+00:00', :revoked)"
        ),
        {
            "id": token_id,
            "agent": agent,
            "via": via,
            "hash": token_hash or f"hash-{token_id}",
            "revoked": revoked,
        },
    )


def test_a_second_active_token_for_one_agent_and_subagent_is_refused(base: Connection):
    _token(base, "tok_1")
    with pytest.raises(IntegrityError):
        _token(base, "tok_2")  # the session's own token (no `via`) again
    _token(base, "tok_3", via="reviewer")
    with pytest.raises(IntegrityError):
        _token(base, "tok_4", via="reviewer")


def test_a_revoked_token_makes_room_for_a_new_one(base: Connection):
    _token(base, "tok_1", revoked="2026-12-01T13:00:00+00:00")
    _token(base, "tok_2")
    _token(base, "tok_3", revoked="2026-12-01T13:00:00+00:00")  # revoked ones pile up


def test_two_agents_may_each_hold_a_token(base: Connection):
    _token(base, "tok_1")
    _token(base, "tok_2", agent="a2")


def test_a_token_needs_an_existing_agent(base: Connection):
    with pytest.raises(IntegrityError):
        _token(base, "tok_1", agent="ghost")


def test_a_token_hash_is_unique_and_a_blank_via_is_refused(base: Connection):
    _token(base, "tok_1", token_hash="same")
    with pytest.raises(IntegrityError):
        _token(base, "tok_2", via="x", token_hash="same")
    with pytest.raises(IntegrityError):
        _token(base, "tok_3", via="")
