"""`/mcp` is private by default: every request needs a bearer token the server can verify."""

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy.exc import OperationalError

from kairos.features.tokens.service import TokenService

from .conftest import ORIGIN, PASSWORD, issue, register, revoke_all, tool_names

JSON_RPC: dict[str, object] = {"jsonrpc": "2.0", "id": 1, "method": "tools/list", "params": {}}
ACCEPT = {"Accept": "application/json, text/event-stream", "Content-Type": "application/json"}
METHODS = ("GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS")
PATHS = ("/mcp", "/mcp/", "/mcp/x", "/mcp/a/b", "/mcp/..%2Fapi")


def _post(web: TestClient, headers: dict[str, str] | None = None, path: str = "/mcp"):
    return web.post(path, json=JSON_RPC, headers={**ACCEPT, **(headers or {})})


def test_a_request_without_a_token_is_401_and_says_how_to_authenticate(web: TestClient):
    response = _post(web)
    assert response.status_code == 401
    assert response.headers["www-authenticate"] == "Bearer"
    assert response.json()["code"] == "unauthenticated"
    assert response.headers["cache-control"] == "no-store"


@pytest.mark.parametrize("method", METHODS)
@pytest.mark.parametrize("path", PATHS)
def test_every_method_on_every_path_under_mcp_refuses_an_anonymous_caller(
    web: TestClient, method: str, path: str
):
    response = web.request(method, path, headers=ACCEPT, follow_redirects=False)
    assert response.status_code == 401, (method, path, response.status_code)


def test_a_token_that_is_not_a_bearer_secret_is_refused(web: TestClient, app: FastAPI):
    register(app, "a1")
    secret = issue(app, "a1")
    for value in (
        f"bearer {secret}",  # the scheme is `Bearer`, spelled exactly
        f"Bearer  {secret}",
        f"Bearer {secret} ",
        f"Bearer {secret}x",
        "Bearer ",
        "Bearer",
        f"Basic {secret}",
        secret,
        "Bearer kai_" + "A" * 43,  # well formed, unknown
        "Bearer " + "x" * 100_000,
    ):
        status = _post(web, {"Authorization": value}).status_code
        assert status in (400, 401), (value[:30], status)


def test_two_authorization_headers_are_refused(web: TestClient, app: FastAPI):
    register(app, "a1")
    secret = issue(app, "a1")
    response = web.post(
        "/mcp",
        json=JSON_RPC,
        headers=[  # pyright: ignore[reportArgumentType]
            ("Accept", ACCEPT["Accept"]),
            ("Authorization", f"Bearer {secret}"),
            ("Authorization", f"Bearer {secret}"),
        ],
    )
    assert response.status_code == 401


def test_a_token_in_the_query_string_is_not_a_token(web: TestClient, app: FastAPI):
    register(app, "a1")
    secret = issue(app, "a1")
    assert _post(web, path=f"/mcp?token={secret}&access_token={secret}").status_code == 401


@pytest.mark.parametrize(
    "origin",
    ["null", "http://evil.example", "http://localhost:8000.evil.com", "https://localhost:8000"],
)
def test_a_foreign_origin_is_403_with_or_without_a_token(
    web: TestClient, app: FastAPI, origin: str
):
    register(app, "a1")
    secret = issue(app, "a1")
    headers = {"Origin": origin}
    assert _post(web, headers).status_code == 403
    assert _post(web, {**headers, "Authorization": f"Bearer {secret}"}).status_code == 403


def test_a_foreign_host_never_reaches_mcp(web: TestClient):
    response = _post(web, {"Host": "evil.example"})
    assert response.status_code == 400  # the app-wide trusted-host check, before any route


def test_the_owners_cookie_opens_nothing_under_mcp(web: TestClient):
    login = web.post("/api/session", json={"password": PASSWORD}, headers={"Origin": ORIGIN})
    assert login.status_code == 200
    assert _post(web).status_code == 401


def test_a_bearer_token_opens_nothing_under_api(web: TestClient, app: FastAPI):
    register(app, "a1")
    secret = issue(app, "a1")
    headers = {"Authorization": f"Bearer {secret}"}
    for path in ("/api/tasks", "/api/projects", "/api/session", "/api/openapi.json"):
        assert web.get(path, headers=headers).status_code == 401, path


def test_a_revoked_token_is_refused_on_its_next_request(web: TestClient, app: FastAPI):
    register(app, "a1")
    secret = issue(app, "a1")
    headers = {"Authorization": f"Bearer {secret}"}
    assert _post(web, headers).status_code != 401
    revoke_all(app)
    assert _post(web, headers).status_code == 401


def test_a_busy_database_is_a_503_with_retry_after_and_not_a_500(
    web: TestClient, app: FastAPI, monkeypatch: pytest.MonkeyPatch
):
    register(app, "a1")
    secret = issue(app, "a1")

    def busy(_self: TokenService, _bearer: str) -> None:
        raise OperationalError("SELECT 1", {}, Exception("database is locked"))

    monkeypatch.setattr(TokenService, "authenticate", busy)
    response = _post(web, {"Authorization": f"Bearer {secret}"})
    assert response.status_code == 503
    assert response.headers["retry-after"] == "1"
    assert secret not in response.text


def test_a_real_client_connects_with_a_valid_token_and_not_without(live: str, app: FastAPI):
    register(app, "a1")
    secret = issue(app, "a1")
    assert isinstance(tool_names(live, secret), list)
    with pytest.raises(BaseException):  # noqa: B017 - the SDK raises its own group of errors
        tool_names(live, "kai_" + "A" * 43)


def test_the_secret_never_appears_in_a_refusal(web: TestClient, app: FastAPI):
    register(app, "a1")
    secret = issue(app, "a1")
    revoke_all(app)
    response = _post(web, {"Authorization": f"Bearer {secret}"})
    assert response.status_code == 401 and secret not in response.text
    assert secret not in str(dict(response.headers))
