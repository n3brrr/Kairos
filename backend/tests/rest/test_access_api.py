"""The one door with no identity, and the owner's side of it (slice 6 design §1)."""

import hashlib

import pytest

from .conftest import ORIGIN, Api

HASH = hashlib.sha256(b"kai_" + b"A" * 43).hexdigest()


def body(**changes: object) -> dict[str, object]:
    return {
        "agent_id": "builder",
        "kind": "agent",
        "task_types": ["chore"],
        "project_ids": ["p1"],
        "token_hash": HASH,
        **changes,
    }


def ask(
    api: Api,
    changes: dict[str, object] | None = None,
    *,
    headers: dict[str, str] | None = None,
):
    """As a terminal would: no cookie, no Origin, no CSRF token."""
    api.client.cookies.clear()
    return api.client.post("/api/access-requests", json=body(**(changes or {})), headers=headers)


def test_a_terminal_asks_without_logging_in(api: Api):
    before = api.event_count()
    response = ask(api)
    assert response.status_code == 200, response.text
    assert response.json()["code"] == HASH[:6].upper()
    assert set(response.json()) == {"id", "code"}
    assert api.event_count() == before + 1


@pytest.mark.parametrize("origin", [ORIGIN, "null", "http://evil.example"])
def test_a_browser_cannot_ask_for_anyone(api: Api, origin: str):
    before = api.event_count()
    response = ask(api, headers={"Origin": origin})
    assert response.status_code == 403
    assert response.json()["code"] == "bad_origin"
    assert api.event_count() == before


@pytest.mark.parametrize(
    "changes",
    [
        {"token_hash": "A" * 64},
        {"token_hash": "ab"},
        {"kind": "owner"},
        {"agent_id": "../x"},
        {"queue_limit": 50},
        {"task_types": [f"t{n}" for n in range(21)]},
        {"project_ids": [f"p{n}" for n in range(21)]},
    ],
)
def test_a_malformed_request_writes_nothing(api: Api, changes: dict[str, object]):
    before = api.event_count()
    assert ask(api, changes).status_code == 422
    assert api.event_count() == before


def test_the_list_and_the_decision_are_the_owners_alone(api: Api):
    request_id = ask(api).json()["id"]
    assert api.client.get("/api/access-requests").status_code == 401
    refused = api.client.post(
        f"/api/access-requests/{request_id}/resolve",
        json={"approve": True},
        headers={"Origin": ORIGIN},
    )
    assert refused.status_code == 401


def test_the_owner_reads_and_approves_without_ever_seeing_the_hash(api: Api, project: str):
    cookies = dict(api.client.cookies)
    request_id = ask(api).json()["id"]
    api.client.cookies.update(cookies)

    listed = api.get("/api/access-requests")
    assert listed.status_code == 200, listed.text
    (card,) = listed.json()
    assert card["code"] == HASH[:6].upper() and card["agent_id"] == "builder"
    assert card["task_types"] == ["chore"] and card["project_ids"] == ["p1"]
    assert HASH not in listed.text

    decided = api.post(f"/api/access-requests/{request_id}/resolve", {"approve": True})
    assert decided.status_code == 200, decided.text
    assert HASH not in decided.text
    assert api.get("/api/access-requests").json() == []
    assert [a["id"] for a in api.get("/api/agents").json()] == ["builder"]
