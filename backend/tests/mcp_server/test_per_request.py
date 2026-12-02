"""Identity and caching are decided request by request, whatever the connection."""

import json
import threading
from typing import Any

import httpx2
from fastapi import FastAPI
from fastapi.testclient import TestClient

from .conftest import issue, register

CALL: dict[str, object] = {
    "jsonrpc": "2.0",
    "id": 1,
    "method": "tools/call",
    "params": {"name": "get_context", "arguments": {}},
}


def _headers(token: str) -> dict[str, str]:
    return {
        "Authorization": f"Bearer {token}",
        "Accept": "application/json, text/event-stream",
        "MCP-Protocol-Version": "2025-06-18",
    }


def _payload(response: Any) -> dict[str, Any]:
    """The JSON-RPC answer, whether the server sent plain JSON or one server-sent event."""
    if "application/json" in response.headers.get("content-type", ""):
        return response.json()
    for line in response.text.splitlines():
        if line.startswith("data:"):
            return json.loads(line[5:])
    raise AssertionError(response.text)


def _identity(client: httpx2.Client, base: str, token: str) -> str:
    response = client.post(f"{base}/mcp", json=CALL, headers=_headers(token))
    assert response.status_code == 200, response.text
    return _payload(response)["result"]["structuredContent"]["identity"]["id"]


def test_two_tokens_on_one_connection_are_two_identities(live: str, app: FastAPI):
    register(app, "a1")
    register(app, "a2")
    tokens = {"a1": issue(app, "a1"), "a2": issue(app, "a2")}
    order = ["a1", "a2", "a2", "a1", "a1", "a2", "a1", "a2"] * 3
    with httpx2.Client() as one_connection:
        seen = [_identity(one_connection, live, tokens[who]) for who in order]
    assert seen == order


def test_concurrent_callers_never_see_each_others_identity(live: str, app: FastAPI):
    register(app, "a1")
    register(app, "a2")
    tokens = {"a1": issue(app, "a1"), "a2": issue(app, "a2")}
    wrong: list[tuple[str, str]] = []

    def worker(who: str) -> None:
        with httpx2.Client() as client:
            for _ in range(12):
                got = _identity(client, live, tokens[who])
                if got != who:
                    wrong.append((who, got))

    threads = [threading.Thread(target=worker, args=(who,)) for who in ("a1", "a2") * 4]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join(timeout=60)
    assert wrong == []


def test_an_authenticated_response_is_marked_no_store_too(web: TestClient, app: FastAPI):
    register(app, "a1")
    response = web.post("/mcp", json=CALL, headers=_headers(issue(app, "a1")))
    assert response.status_code == 200
    assert response.headers["cache-control"] == "no-store"
