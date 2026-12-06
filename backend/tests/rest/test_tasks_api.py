"""`/api/tasks`: list, read, history, create and move, as the owner."""

from typing import cast

import pytest
from sqlalchemy import text

from kairos.features.history.verify import verify_chain

from .conftest import Api, task_body

FORBIDDEN_KEYS = {"prev_hash", "password", "password_hash", "token", "session", "secret"}


def _keys(value: object) -> set[str]:
    """Every object key found anywhere in a decoded JSON document."""
    if isinstance(value, dict):
        mapping = cast(dict[str, object], value)
        found = set(mapping)
        for item in mapping.values():
            found |= _keys(item)
        return found
    if isinstance(value, list):
        found: set[str] = set()
        for item in cast(list[object], value):
            found |= _keys(item)
        return found
    return set()


def test_the_owner_creates_lists_reads_and_moves_a_task(api: Api, project: str):
    created = api.post("/api/tasks", task_body(description="Explain the board."))
    assert created.status_code == 200, created.text
    task = created.json()
    assert len(task["id"]) >= 16  # the server made the id
    assert task["status"] == "backlog" and task["created_by"] == "owner"
    assert task["criteria"] == [{"id": "c1", "text": "The docs build", "evidence": []}]
    assert task["blocked_by"] == [] and task["assignee"] is None

    assert [t["id"] for t in api.get("/api/tasks").json()] == [task["id"]]
    read = api.get(f"/api/tasks/{task['id']}").json()
    assert read.pop("status_since") and task.pop("status_since") is None
    assert read == task

    moved = api.post(f"/api/tasks/{task['id']}/move", {"to": "ready"})
    assert moved.status_code == 200 and moved.json()["status"] == "ready"
    assert api.get(f"/api/tasks/{task['id']}").json()["status"] == "ready"


def test_a_client_chosen_id_is_used(api: Api, project: str):
    response = api.post("/api/tasks", task_body(id="KAI-12"))
    assert response.status_code == 200 and response.json()["id"] == "KAI-12"


def test_the_list_filters_by_status_and_refuses_an_unknown_one(api: Api, task_id: str):
    assert len(api.get("/api/tasks", status="backlog").json()) == 1
    assert api.get("/api/tasks", status="ready").json() == []
    assert api.get("/api/tasks", assignee="a1").json() == []
    assert api.get("/api/tasks", status="nonsense").status_code == 422


def test_the_list_sorts_by_priority_on_request_and_keeps_creation_order_on_ties(
    api: Api, project: str
):
    for task_id, priority in [("a", "P2"), ("b", "P0"), ("c", "P3"), ("d", "P0"), ("e", "P1")]:
        created = api.post("/api/tasks", task_body(id=task_id, priority=priority))
        assert created.status_code == 200, created.text

    def ids(**params: str) -> list[str]:
        return [task["id"] for task in api.get("/api/tasks", **params).json()]

    assert ids() == ["a", "b", "c", "d", "e"]
    assert ids(sort="created") == ["a", "b", "c", "d", "e"]
    assert ids(sort="priority") == ["b", "d", "e", "a", "c"]
    assert ids(sort="priority", status="backlog") == ["b", "d", "e", "a", "c"]
    assert api.get("/api/tasks", sort="nonsense").status_code == 422


def test_the_history_lists_the_events_with_their_own_hash_only(api: Api, task_id: str):
    api.post(f"/api/tasks/{task_id}/move", {"to": "ready"})
    history = api.get(f"/api/tasks/{task_id}/history")
    assert history.status_code == 200
    events = history.json()
    assert [e["type"] for e in events] == ["item_created", "status_changed"]
    assert events[1]["payload"] == {"from": "backlog", "to": "ready"}
    assert events[1]["actor_kind"] == "owner" and events[1]["actor_id"] == "owner"
    assert not (_keys(events) & FORBIDDEN_KEYS)
    assert all(len(e["hash"]) == 64 for e in events)


def test_a_full_run_leaves_a_verifiable_event_log(api: Api, task_in_review: str):
    assert api.get("/api/tasks", status="in_review").json()[0]["id"] == task_in_review
    with api.app.state.engine.connect() as conn:
        assert verify_chain(conn).ok


def test_no_response_carries_a_secret(api: Api, task_in_review: str):
    for path in ("/api/tasks", f"/api/tasks/{task_in_review}", "/api/approvals", "/api/projects"):
        assert not (_keys(api.get(path).json()) & FORBIDDEN_KEYS), path


# --- every refusal of the table ------------------------------------------------------------


def test_an_unknown_task_is_a_404_with_the_problem_body(api: Api, project: str):
    for response in (
        api.get("/api/tasks/nope"),
        api.get("/api/tasks/nope/history"),
        api.post("/api/tasks/nope/move", {"to": "ready"}),
    ):
        assert response.status_code == 404
        assert response.json() == {"code": "not_found", "message": "No such task.", "gates": []}


def test_a_failed_gate_is_a_409_that_lists_the_gates(api: Api, task_id: str):
    api.post(f"/api/tasks/{task_id}/move", {"to": "ready"})
    api.post(f"/api/tasks/{task_id}/move", {"to": "in_progress"})
    response = api.post(f"/api/tasks/{task_id}/move", {"to": "in_review"})
    assert response.status_code == 409
    body = response.json()
    assert body["code"] == "gate_failed"
    gates = {g["code"] for g in body["gates"]}
    assert {"criteria_without_evidence", "empty_delivery_summary"} <= gates
    assert api.get(f"/api/tasks/{task_id}").json()["status"] == "in_progress"


def test_an_invalid_transition_is_a_409(api: Api, task_id: str):
    response = api.post(f"/api/tasks/{task_id}/move", {"to": "done"})
    assert response.status_code == 409 and response.json()["code"] == "invalid_transition"


def test_a_missing_reason_is_a_422(api: Api, task_id: str):
    api.post(f"/api/tasks/{task_id}/move", {"to": "cancelled"})
    response = api.post(f"/api/tasks/{task_id}/move", {"to": "backlog"})
    assert response.status_code == 422 and response.json()["code"] == "reason_required"


def test_a_taken_id_is_a_409(api: Api, project: str):
    assert api.post("/api/tasks", task_body(id="t1")).status_code == 200
    response = api.post("/api/tasks", task_body(id="t1"))
    assert response.status_code == 409 and response.json()["code"] == "already_exists"


def test_an_id_that_names_a_project_is_a_409_too(api: Api, project: str):
    response = api.post("/api/tasks", task_body(id="p1"))
    assert response.status_code == 409 and response.json()["code"] == "already_exists"


def test_a_task_in_an_unknown_project_or_of_an_unknown_type_is_a_404(api: Api, project: str):
    assert api.post("/api/tasks", task_body(project_id="nope")).status_code == 404
    assert api.post("/api/tasks", task_body(type="nope")).status_code == 404


# --- what a client sends is checked before the domain sees it ------------------------------


@pytest.mark.parametrize(
    "changes",
    [
        {"title": ""},
        {"title": "   "},
        {"title": "bad\u0000title"},
        {"title": "lone \ud800 surrogate"},
        {"id": ""},
        {"id": "two words"},
        {"id": "x" * 129},
        {"id": "nul\u0000id"},
        {"project_id": ""},
        {"type": " "},
        {"priority": "P9"},
        {"labels": ["fine", ""]},
        {"start_date": "tomorrow"},
        {"description": "bad\u0000"},
        {"criteria": [{"id": "", "text": "x"}]},
        {"criteria": [{"id": "c1", "text": "x"}, {"id": "c1", "text": "y"}]},
    ],
)
def test_bad_input_is_a_422_and_never_a_500(api: Api, project: str, changes: dict[str, object]):
    before = api.event_count()
    response = api.post("/api/tasks", task_body(**changes))
    assert response.status_code == 422, response.text
    assert api.event_count() == before


@pytest.mark.parametrize(
    "field", ["via", "actor", "created_by", "status", "assignee", "blocked_by"]
)
def test_a_field_the_server_decides_is_refused_not_trusted(api: Api, project: str, field: str):
    response = api.post("/api/tasks", task_body(**{field: "owner"}))
    assert response.status_code == 422
    assert api.get("/api/tasks").json() == []


def test_a_move_to_an_unknown_status_or_with_extra_fields_is_a_422(api: Api, task_id: str):
    assert api.post(f"/api/tasks/{task_id}/move", {"to": "flying"}).status_code == 422
    assert api.post(f"/api/tasks/{task_id}/move", {"to": "ready", "via": "x"}).status_code == 422
    assert api.post(f"/api/tasks/{task_id}/move", {}).status_code == 422
    assert api.post(f"/api/tasks/{task_id}/move", {"to": "ready", "reason": " "}).status_code == 422


def test_a_422_never_repeats_what_was_sent(api: Api, project: str):
    response = api.post("/api/tasks", task_body(priority="SECRET-VALUE"))
    assert response.status_code == 422 and "SECRET-VALUE" not in response.text


def test_a_refused_write_changes_nothing(api: Api, task_id: str):
    with api.app.state.engine.connect() as conn:
        before = conn.execute(text("SELECT count(*) FROM items")).scalar_one()
    assert api.post(f"/api/tasks/{task_id}/move", {"to": "done"}).status_code == 409
    assert api.post("/api/tasks", task_body(id=task_id)).status_code == 409
    with api.app.state.engine.connect() as conn:
        assert conn.execute(text("SELECT count(*) FROM items")).scalar_one() == before


@pytest.mark.parametrize("bad_id", ["a/b", "..", "a%2Fb", "a?b", "t\x071", "t​1"])
def test_an_id_no_route_could_address_is_refused_when_it_is_chosen(
    api: Api, project: str, bad_id: str
):
    response = api.post("/api/tasks", task_body(id=bad_id))
    assert response.status_code == 422
    assert api.get("/api/tasks").json() == []


def test_every_id_the_api_accepts_can_be_read_back(api: Api, project: str):
    for good_id in ("KAI-12", "a.b", "v1.2:3", "UPPER_lower-9"):
        assert api.post("/api/tasks", task_body(id=good_id)).status_code == 200
        assert api.get(f"/api/tasks/{good_id}").json()["id"] == good_id


def test_a_move_from_a_status_the_task_has_left_is_a_409_that_writes_nothing(
    api: Api, task_id: str
):
    api.post(f"/api/tasks/{task_id}/move", {"to": "ready"})
    before = api.event_count()
    response = api.post(
        f"/api/tasks/{task_id}/move", {"to": "cancelled", "expected_status": "backlog"}
    )
    assert response.status_code == 409
    assert response.json() == {
        "code": "stale",
        "message": "The task is now in ready; reload.",
        "gates": [],
    }
    assert api.event_count() == before
    assert api.get(f"/api/tasks/{task_id}").json()["status"] == "ready"


def test_a_move_that_expects_the_right_status_goes_through(api: Api, task_id: str):
    response = api.post(f"/api/tasks/{task_id}/move", {"to": "ready", "expected_status": "backlog"})
    assert response.status_code == 200 and response.json()["status"] == "ready"


def test_an_unknown_expected_status_is_a_422(api: Api, task_id: str):
    body = {"to": "ready", "expected_status": "flying"}
    assert api.post(f"/api/tasks/{task_id}/move", body).status_code == 422


def _events(api: Api, task_id: str, type: str) -> list[dict[str, object]]:
    history = api.get(f"/api/tasks/{task_id}/history").json()
    return [e for e in history if e["type"] == type]


def test_a_patch_changes_only_the_sent_fields_and_writes_one_event(api: Api, task_id: str):
    before = api.get(f"/api/tasks/{task_id}").json()
    patched = api.patch(f"/api/tasks/{task_id}", {"title": "A new title", "labels": ["x", "y"]})
    assert patched.status_code == 200, patched.text
    after = patched.json()
    assert after["title"] == "A new title" and after["labels"] == ["x", "y"]
    for field in ("description", "priority", "due_date", "start_date", "recurrence", "criteria"):
        assert after[field] == before[field], field
    updated = _events(api, task_id, "fields_updated")
    assert len(updated) == 1


def test_a_patch_can_clear_a_date(api: Api, task_id: str):
    assert api.patch(f"/api/tasks/{task_id}", {"due_date": "2026-12-31"}).json()["due_date"]
    cleared = api.patch(f"/api/tasks/{task_id}", {"due_date": None})
    assert cleared.status_code == 200, cleared.text
    assert cleared.json()["due_date"] is None


@pytest.mark.parametrize(
    "body",
    [
        {},
        {"id": "other"},
        {"status": "done"},
        {"created_by": "someone"},
        {"title": "   "},
        {"title": None},
        {"labels": [f"l{n}" for n in range(51)]},
        {"priority": "P9"},
    ],
)
def test_a_patch_it_cannot_read_is_a_422_and_writes_nothing(
    api: Api, task_id: str, body: dict[str, object]
):
    before = api.event_count()
    assert api.patch(f"/api/tasks/{task_id}", body).status_code == 422
    assert api.event_count() == before


def test_comments_are_kept_oldest_first(api: Api, task_id: str):
    for words in ("first", "second"):
        added = api.post(f"/api/tasks/{task_id}/comments", {"text": words})
        assert added.status_code == 200, added.text
        assert added.json()["id"] == task_id
    comments = api.get(f"/api/tasks/{task_id}/comments")
    assert comments.status_code == 200
    assert [(c["author"], c["text"]) for c in comments.json()] == [
        ("owner", "first"),
        ("owner", "second"),
    ]
    assert comments.json()[0]["at"]


@pytest.mark.parametrize("text", ["x" * 50_001, "\ud800", "   "])
def test_a_comment_it_cannot_accept_is_a_422_and_writes_nothing(api: Api, task_id: str, text: str):
    before = api.event_count()
    assert api.post(f"/api/tasks/{task_id}/comments", {"text": text}).status_code == 422
    assert api.event_count() == before
    assert api.get(f"/api/tasks/{task_id}/comments").json() == []


def test_the_new_task_routes_say_not_found_for_an_unknown_task(api: Api, project: str):
    assert api.patch("/api/tasks/nope", {"title": "x"}).status_code == 404
    assert api.post("/api/tasks/nope/comments", {"text": "x"}).status_code == 404
    assert api.get("/api/tasks/nope/comments").status_code == 404


def test_a_long_history_keeps_the_newest_events(
    api: Api, task_id: str, monkeypatch: pytest.MonkeyPatch
):
    monkeypatch.setattr("kairos.features.tasks.queries._HISTORY_LIMIT", 3)
    for words in ("one", "two", "three", "four"):
        assert api.post(f"/api/tasks/{task_id}/comments", {"text": words}).status_code == 200
    events = api.get(f"/api/tasks/{task_id}/history").json()
    assert len(events) == 3
    assert [e["seq"] for e in events] == sorted(e["seq"] for e in events)
    assert events[-1]["type"] == "comment_added"
    assert "item_created" not in {e["type"] for e in events}
