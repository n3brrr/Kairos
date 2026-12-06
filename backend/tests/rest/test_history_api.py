"""`/api/events`: what happened lately, for the owner."""

from datetime import datetime, timedelta, timezone

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text

from .conftest import ORIGIN, PASSWORD, Api


def test_events_come_newest_first(api: Api, task_id: str):
    api.post(f"/api/tasks/{task_id}/move", {"to": "ready"})
    events = api.get("/api/events").json()
    assert [e["seq"] for e in events] == sorted((e["seq"] for e in events), reverse=True)
    assert events[0]["type"] == "status_changed" and events[0]["entity_id"] == task_id


def test_they_filter_by_type_and_limit(api: Api, task_id: str):
    created = api.get("/api/events", type="item_created").json()
    assert {e["type"] for e in created} == {"item_created"}
    assert len(created) == 2  # the project and the task
    assert len(api.get("/api/events", limit=1).json()) == 1


def test_since_is_inclusive_and_read_in_any_offset(api: Api, task_id: str):
    newest = api.get("/api/events", limit=1).json()[0]
    at = datetime.fromisoformat(newest["at"]).astimezone(timezone(timedelta(hours=5)))
    kept = api.get("/api/events", since=at.isoformat()).json()
    assert newest["seq"] in [e["seq"] for e in kept]
    after = (at + timedelta(seconds=1)).isoformat()
    assert api.get("/api/events", since=after).json() == []


@pytest.mark.parametrize(
    "query",
    [{"since": "2026-12-01T09:00:00"}, {"limit": 0}, {"limit": 201}, {"type": "nothing"}],
)
def test_a_query_it_cannot_read_is_a_422(api: Api, query: dict[str, object]):
    assert api.get("/api/events", **query).status_code == 422


def test_it_needs_a_session_and_shows_no_secret(api: Api, task_id: str):
    # Not as a context manager: the app is already running.
    assert TestClient(api.app, base_url=ORIGIN).get("/api/events").status_code == 401
    body = api.get("/api/events", limit=200).text
    assert PASSWORD not in body and api.csrf not in body and "argon2" not in body


def test_every_event_carries_its_own_hash_as_stored(api: Api, task_id: str):
    api.post(f"/api/tasks/{task_id}/move", {"to": "ready"})
    events = api.get("/api/events").json()
    assert len({e["hash"] for e in events}) == len(events)
    with api.app.state.engine.connect() as conn:
        stored = dict(conn.execute(text("SELECT seq, hash FROM events")).all())
    assert {e["seq"]: e["hash"] for e in events} == stored


def test_the_chain_check_is_ok_on_a_good_log(api: Api, task_id: str):
    result = api.get("/api/history/verify")
    assert result.status_code == 200
    assert result.json() == {"ok": True, "checked": api.event_count(), "broken_at": None}


def test_the_chain_check_names_the_first_broken_event(api: Api, task_id: str):
    with api.app.state.engine.begin() as conn:
        for trigger in ("events_no_update", "events_no_delete"):
            conn.execute(text(f"DROP TRIGGER {trigger}"))
        conn.execute(text("UPDATE events SET payload = '{\"x\": 1}' WHERE seq = 2"))
    result = api.get("/api/history/verify").json()
    assert result == {"ok": False, "checked": 1, "broken_at": 2}


def test_the_chain_check_needs_a_session(api: Api):
    assert TestClient(api.app, base_url=ORIGIN).get("/api/history/verify").status_code == 401
