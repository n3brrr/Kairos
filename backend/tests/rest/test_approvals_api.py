"""`/api/approvals`: the owner reads the queue and decides each request."""

from .conftest import Api


def test_a_delivery_waits_in_the_queue_with_who_asked_and_why(api: Api, task_in_review: str):
    queue = api.get("/api/approvals")
    assert queue.status_code == 200
    [request] = queue.json()
    assert request.pop("requested_at")
    assert [request] == [
        {
            "task_id": task_in_review,
            "kind": "delivery",
            "requested_by": "owner",
            "reason": "",
            "state": "pending",
            "note": None,
        }
    ]


def test_an_empty_queue_is_an_empty_list(api: Api, task_id: str):
    assert api.get("/api/approvals").json() == []


def test_approving_a_delivery_finishes_the_task_and_empties_the_queue(
    api: Api, task_in_review: str
):
    response = api.post(f"/api/approvals/{task_in_review}/resolve", {"approve": True})
    assert response.status_code == 200
    assert response.json()["task"]["status"] == "done"
    assert response.json()["request"]["state"] == "approved"
    assert api.get("/api/approvals").json() == []


def test_rejecting_with_a_note_sends_the_task_back_to_ready(api: Api, task_in_review: str):
    response = api.post(
        f"/api/approvals/{task_in_review}/resolve", {"approve": False, "note": "Add tests."}
    )
    assert response.status_code == 200
    assert response.json()["task"]["status"] == "ready"
    assert response.json()["request"] == {
        "task_id": task_in_review,
        "kind": "delivery",
        "requested_by": "owner",
        "reason": "",
        "state": "rejected",
        "note": "Add tests.",
        "requested_at": None,
    }


def test_rejecting_without_a_note_is_a_422_and_the_request_stays(api: Api, task_in_review: str):
    response = api.post(f"/api/approvals/{task_in_review}/resolve", {"approve": False})
    assert response.status_code == 422 and response.json()["code"] == "reason_required"
    assert len(api.get("/api/approvals").json()) == 1


def test_resolving_twice_is_a_409(api: Api, task_in_review: str):
    api.post(f"/api/approvals/{task_in_review}/resolve", {"approve": True})
    again = api.post(f"/api/approvals/{task_in_review}/resolve", {"approve": True})
    assert again.status_code == 409 and again.json()["code"] == "request_not_pending"


def test_a_task_with_nothing_pending_is_a_409_and_an_unknown_task_a_404(api: Api, task_id: str):
    assert api.post(f"/api/approvals/{task_id}/resolve", {"approve": True}).status_code == 409
    assert api.post("/api/approvals/nope/resolve", {"approve": True}).status_code == 404


def test_the_decision_is_written_to_the_history(api: Api, task_in_review: str):
    api.post(f"/api/approvals/{task_in_review}/resolve", {"approve": True})
    types = [e["type"] for e in api.get(f"/api/tasks/{task_in_review}/history").json()]
    assert types[-2:] == ["status_changed", "approval_resolved"]


def test_the_body_takes_no_actor(api: Api, task_in_review: str):
    response = api.post(
        f"/api/approvals/{task_in_review}/resolve", {"approve": True, "actor": "agent"}
    )
    assert response.status_code == 422
    assert len(api.get("/api/approvals").json()) == 1
