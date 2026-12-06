"""The owner's token routes: the secret is returned once and kept nowhere else."""

import hashlib

from sqlalchemy import text

from .conftest import Api

AGENT: dict[str, object] = {
    "id": "a1",
    "kind": "agent",
    "allowed_task_types": [],
    "allowed_project_ids": [],
    "queue_limit": 1,
}


def _register(api: Api) -> None:
    assert api.post("/api/agents", AGENT).status_code == 200


def _mcp_status(api: Api, secret: str) -> int:
    headers = {
        "Authorization": f"Bearer {secret}",
        "Content-Type": "application/json",
        "Accept": "application/json, text/event-stream",
    }
    body = '{"jsonrpc":"2.0","id":1,"method":"ping"}'
    return api.client.post("/mcp", content=body, headers=headers).status_code


def _everything_stored(api: Api) -> str:
    with api.app.state.engine.connect() as conn:
        events = conn.execute(text("SELECT payload FROM events")).scalars().all()
    return " ".join(events)


def test_the_issued_secret_authenticates_and_is_shown_once(api: Api):
    _register(api)
    response = api.post("/api/tokens", {"agent_id": "a1"})
    assert response.status_code == 200, response.text
    issued = response.json()
    assert issued["secret"].startswith("kai_")
    assert issued["token_id"].startswith("tok_")
    assert response.headers["cache-control"] == "no-store"
    assert _mcp_status(api, issued["secret"]) == 200

    listed = api.get("/api/tokens")
    assert listed.status_code == 200
    assert issued["secret"] not in listed.text
    assert "secret" not in listed.json()[0]
    assert "hash" not in listed.text
    digest = hashlib.sha256(issued["secret"].encode()).hexdigest()
    assert issued["secret"] not in _everything_stored(api)
    assert digest not in listed.text
    assert digest not in _everything_stored(api)


def test_a_second_active_token_for_the_same_agent_is_refused(api: Api):
    _register(api)
    assert api.post("/api/tokens", {"agent_id": "a1"}).status_code == 200
    again = api.post("/api/tokens", {"agent_id": "a1"})
    assert again.status_code == 409
    assert again.json()["code"] == "already_exists"
    assert api.post("/api/tokens", {"agent_id": "a1", "via": "backend"}).status_code == 200


def test_an_unknown_agent_is_refused(api: Api):
    assert api.post("/api/tokens", {"agent_id": "ghost"}).status_code == 404


def test_revoking_ends_access_on_the_next_request(api: Api):
    _register(api)
    issued = api.post("/api/tokens", {"agent_id": "a1"}).json()
    assert _mcp_status(api, issued["secret"]) == 200
    revoked = api.post(f"/api/tokens/{issued['token_id']}/revoke")
    assert revoked.status_code == 200
    assert revoked.json()["revoked_at"] is not None
    assert _mcp_status(api, issued["secret"]) == 401
    assert api.post("/api/tokens/tok_nope/revoke").status_code == 404


def test_the_routes_are_private_and_strict(api: Api):
    _register(api)
    assert api.post("/api/tokens", {"agent_id": "a1", "secret": "x"}).status_code == 422
    assert api.post("/api/tokens", {}).status_code == 422
    api.client.cookies.clear()
    assert api.get("/api/tokens").status_code == 401
