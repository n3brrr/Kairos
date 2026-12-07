"""The owner assigns a ready task and takes it back (slice 6 design §3)."""

import pytest

from .conftest import Api


def register(api: Api, agent_id: str = "a1", projects: list[str] | None = None) -> None:
    response = api.post(
        "/api/agents",
        {
            "id": agent_id,
            "kind": "agent",
            "allowed_task_types": ["chore"],
            "allowed_project_ids": ["p1"] if projects is None else projects,
            "queue_limit": 3,
        },
    )
    assert response.status_code == 200, response.text


@pytest.fixture
def ready(api: Api, task_id: str) -> str:
    assert api.post(f"/api/tasks/{task_id}/move", {"to": "ready"}).status_code == 200
    return task_id


def test_the_owner_assigns_a_ready_task(api: Api, ready: str):
    register(api)
    response = api.post(f"/api/tasks/{ready}/assign", {"agent_id": "a1"})
    assert response.status_code == 200, response.text
    assert response.json()["assignee"] == "a1"


def test_assigning_out_of_scope_is_refused_and_writes_nothing(api: Api, ready: str):
    register(api, projects=[])
    before = api.event_count()
    response = api.post(f"/api/tasks/{ready}/assign", {"agent_id": "a1"})
    assert response.json()["code"] == "out_of_scope"
    assert api.event_count() == before


def test_assigning_a_backlog_task_is_refused(api: Api, task_id: str):
    register(api)
    response = api.post(f"/api/tasks/{task_id}/assign", {"agent_id": "a1"})
    assert response.json()["code"] == "wrong_status"


def test_an_unknown_agent_is_not_found(api: Api, ready: str):
    response = api.post(f"/api/tasks/{ready}/assign", {"agent_id": "nobody"})
    assert response.status_code == 404
    assert response.json()["code"] == "not_found"


def test_unassigning_needs_a_reason(api: Api, ready: str):
    register(api)
    assert api.post(f"/api/tasks/{ready}/assign", {"agent_id": "a1"}).status_code == 200
    blank = api.post(f"/api/tasks/{ready}/unassign", {"reason": "  "})
    assert blank.status_code == 422
    response = api.post(f"/api/tasks/{ready}/unassign", {"reason": "Wrong agent."})
    assert response.status_code == 200, response.text
    assert response.json()["assignee"] is None
