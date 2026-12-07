"""Every route that changes something refuses a request without the CSRF token."""

import pytest

from .conftest import Api

AGENT: dict[str, object] = {
    "id": "a1",
    "kind": "agent",
    "allowed_task_types": [],
    "allowed_project_ids": [],
    "queue_limit": 1,
}

ROUTES: list[tuple[str, dict[str, object]]] = [
    ("/api/tasks", {"title": "x", "type": "chore", "project_id": "p1"}),
    ("/api/tasks/t1/move", {"to": "ready"}),
    ("/api/tasks/t1/comments", {"text": "x"}),
    ("/api/tasks/t1/assign", {"agent_id": "a1"}),
    ("/api/tasks/t1/unassign", {"reason": "x"}),
    ("/api/approvals/t1/resolve", {"approve": True}),
    ("/api/proposals/1/resolve", {"approve": True}),
    ("/api/projects", {"id": "p2", "title": "x", "area": "x"}),
    ("/api/projects/p1/status", {"status": "paused"}),
    ("/api/epics", {"id": "e1", "project_id": "p1", "title": "x"}),
    ("/api/agents", AGENT),
    ("/api/access-requests/acc_x/resolve", {"approve": True}),
    ("/api/tokens", {"agent_id": "a1"}),
    ("/api/tokens/tok_x/revoke", {}),
]


@pytest.mark.parametrize(("path", "body"), ROUTES)
def test_a_write_without_the_csrf_token_is_a_403_and_writes_nothing(
    api: Api, project: str, path: str, body: dict[str, object]
):
    before = api.event_count()
    assert api.post(path, body, csrf=False).status_code == 403
    assert api.event_count() == before


@pytest.mark.parametrize(("path", "body"), ROUTES)
def test_a_write_with_a_foreign_origin_is_a_403(
    api: Api, project: str, path: str, body: dict[str, object]
):
    headers = {"Origin": "http://localhost:8000.evil.com", "X-CSRF-Token": api.csrf}
    before = api.event_count()
    assert api.client.post(path, json=body, headers=headers).status_code == 403
    assert api.event_count() == before


def test_a_patch_without_the_csrf_token_is_a_403(api: Api, task_id: str):
    before = api.event_count()
    assert api.patch(f"/api/tasks/{task_id}", {"title": "x"}, csrf=False).status_code == 403
    assert api.event_count() == before


def test_a_patch_with_a_foreign_origin_is_a_403(api: Api, task_id: str):
    headers = {"Origin": "http://localhost:8000.evil.com", "X-CSRF-Token": api.csrf}
    before = api.event_count()
    response = api.client.patch(f"/api/tasks/{task_id}", json={"title": "x"}, headers=headers)
    assert response.status_code == 403
    assert api.event_count() == before
