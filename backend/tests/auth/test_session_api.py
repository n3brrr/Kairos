from pathlib import Path

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import text

from kairos.config import Settings
from kairos.features.auth.hasher import PasswordHasher
from kairos.main import create_app

from .conftest import ORIGIN, PASSWORD, FakeClock

COOKIE = "kairos_session"
WRONG = "definitely not the password"
JSON_ORIGIN = {"Origin": ORIGIN}


def _login(api: TestClient, password: str = PASSWORD, origin: str | None = ORIGIN):
    headers = {} if origin is None else {"Origin": origin}
    return api.post("/api/session", json={"password": password}, headers=headers)


def _sessions(app: FastAPI) -> int:
    with app.state.engine.connect() as conn:
        return conn.execute(text("SELECT count(*) FROM sessions")).scalar_one()


def test_login_sets_a_locked_down_cookie_and_returns_the_csrf_token(api: TestClient):
    response = _login(api)
    assert response.status_code == 200
    body = response.json()
    assert set(body) == {"csrf_token", "expires_at"} and len(body["csrf_token"]) >= 32
    cookie = response.headers["set-cookie"].lower()
    assert f"{COOKIE}=" in cookie
    assert "httponly" in cookie and "samesite=strict" in cookie and "path=/" in cookie
    assert "secure" not in cookie
    assert response.headers["cache-control"] == "no-store"


def test_the_cookie_is_secure_when_the_setting_says_so(
    tmp_path: Path, clock: FakeClock, cheap_hasher: PasswordHasher
):
    app = create_app(
        Settings(data_dir=tmp_path / "data", cookie_secure=True), hasher=cheap_hasher, clock=clock
    )
    with TestClient(app, base_url=ORIGIN) as client:
        app.state.auth.create_owner(PASSWORD)
        assert "secure" in _login(client).headers["set-cookie"].lower()


def test_a_wrong_password_is_401_and_says_nothing_about_the_account(api: TestClient):
    response = _login(api, WRONG)
    assert response.status_code == 401
    assert response.json()["code"] == "invalid_credentials"
    assert "set-cookie" not in response.headers


def test_five_failures_lock_the_account_even_for_the_right_password(api: TestClient, app: FastAPI):
    for _ in range(5):
        assert _login(api, WRONG).status_code == 401
    locked = _login(api, PASSWORD)
    assert locked.status_code == 429
    assert locked.json()["code"] == "locked"
    assert locked.headers["retry-after"] == "60"
    assert _sessions(app) == 0


def test_the_lock_ends_when_the_time_is_up(api: TestClient, clock: FakeClock):
    for _ in range(5):
        _login(api, WRONG)
    clock.advance(seconds=59)
    assert _login(api).status_code == 429
    clock.advance(seconds=1)
    assert _login(api).status_code == 200


@pytest.mark.parametrize(
    "origin",
    [None, "null", "http://evil.example", "http://localhost:8000.evil.com", "http://localhost"],
)
def test_login_needs_an_allowed_origin_and_creates_nothing_otherwise(
    api: TestClient, app: FastAPI, origin: str | None
):
    response = _login(api, PASSWORD, origin)
    assert response.status_code == 403
    assert _sessions(app) == 0


def test_a_cookie_sent_with_the_login_is_ignored_and_a_fresh_one_is_issued(api: TestClient):
    api.cookies.set(COOKIE, "attacker-chosen-value")
    response = _login(api)
    assert response.status_code == 200
    assert "attacker-chosen-value" not in response.headers["set-cookie"]


def test_get_session_gives_the_same_csrf_token_so_two_tabs_do_not_fight(api: TestClient):
    first = _login(api).json()["csrf_token"]
    for _ in range(2):  # a reload in this tab, and another tab asking too
        again = api.get("/api/session")
        assert again.status_code == 200 and again.json()["csrf_token"] == first
    token_headers = {**JSON_ORIGIN, "X-CSRF-Token": first}
    assert api.delete("/api/session", headers=token_headers).status_code == 204


def test_without_a_session_get_session_is_401_and_a_bad_cookie_is_cleared(api: TestClient):
    assert api.get("/api/session").status_code == 401
    api.cookies.set(COOKIE, "not-a-real-session")
    response = api.get("/api/session")
    assert response.status_code == 401
    assert (
        f"{COOKIE}=" in response.headers["set-cookie"]
        and "max-age=0" in response.headers["set-cookie"].lower()
    )


def test_logout_needs_the_csrf_token_and_ends_the_session(api: TestClient, app: FastAPI):
    token = _login(api).json()["csrf_token"]
    assert api.delete("/api/session", headers=JSON_ORIGIN).status_code == 403
    assert (
        api.delete("/api/session", headers={**JSON_ORIGIN, "X-CSRF-Token": "wrong"}).status_code
        == 403
    )
    assert _sessions(app) == 1
    response = api.delete("/api/session", headers={**JSON_ORIGIN, "X-CSRF-Token": token})
    assert response.status_code == 204
    assert _sessions(app) == 0
    assert api.get("/api/session").status_code == 401


def test_logout_from_a_foreign_origin_is_refused(api: TestClient, app: FastAPI):
    token = _login(api).json()["csrf_token"]
    response = api.delete(
        "/api/session", headers={"Origin": "http://evil.example", "X-CSRF-Token": token}
    )
    assert response.status_code == 403
    assert _sessions(app) == 1


def test_an_idle_session_is_refused(api: TestClient, clock: FakeClock):
    _login(api)
    clock.advance(hours=12, minutes=1)
    assert api.get("/api/session").status_code == 401


def test_the_interactive_docs_are_off_and_the_schema_is_private(api: TestClient):
    assert api.get("/docs").status_code == 404
    assert api.get("/redoc").status_code == 404
    assert api.get("/openapi.json").status_code == 404
    assert api.get("/api/openapi.json").status_code == 401
    _login(api)
    schema = api.get("/api/openapi.json")
    assert schema.status_code == 200 and "/api/session" in schema.json()["paths"]


def test_the_login_body_is_validated(api: TestClient):
    assert api.post("/api/session", json={}, headers=JSON_ORIGIN).status_code == 422
    assert api.post("/api/session", json={"password": ""}, headers=JSON_ORIGIN).status_code == 422


def test_a_password_in_a_bad_request_is_never_echoed_back(api: TestClient):
    too_long = "p" * 2000
    for body in ({"password": too_long}, {"password": 12345678901234}, {"password": ["x" * 20]}):
        response = api.post("/api/session", json=body, headers=JSON_ORIGIN)
        assert response.status_code == 422
        assert response.json()["code"] == "invalid_request"
        raw = response.text
        assert too_long not in raw and "12345678901234" not in raw and "x" * 20 not in raw
        assert "input" not in response.json()["errors"][0]


def test_the_login_model_does_not_print_the_password():
    from kairos.features.auth.api import LoginRequest

    assert "hunter2-hunter2" not in repr(LoginRequest(password="hunter2-hunter2"))


def test_the_cookie_lives_exactly_as_long_as_the_absolute_session_limit(api: TestClient):
    assert "max-age=604800" in _login(api).headers["set-cookie"].lower()


def test_logout_clears_the_cookie(api: TestClient):
    token = _login(api).json()["csrf_token"]
    response = api.delete("/api/session", headers={**JSON_ORIGIN, "X-CSRF-Token": token})
    cookie = response.headers["set-cookie"].lower()
    assert f"{COOKIE}=" in cookie and "max-age=0" in cookie
