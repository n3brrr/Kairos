"""The guard makes every `/api` route private unless it is on the explicit allow-list."""

import re

from fastapi import FastAPI
from fastapi.routing import APIRoute
from fastapi.testclient import TestClient

from kairos.features.auth.guard import PUBLIC_ROUTES

from .conftest import ORIGIN, PASSWORD

UNSAFE = ("POST", "PUT", "PATCH", "DELETE")


def _login(api: TestClient) -> str:
    response = api.post("/api/session", json={"password": PASSWORD}, headers={"Origin": ORIGIN})
    assert response.status_code == 200
    return response.json()["csrf_token"]


def _add_throwaway_routes(app: FastAPI) -> list[str]:
    """Routes a developer might add without thinking about authentication."""
    writes: list[str] = []

    @app.get("/api/zzz-read")
    def read() -> dict[str, str]:
        return {"secret": "data"}

    @app.post("/api/zzz-write")
    def write() -> dict[str, str]:
        writes.append("written")
        return {"ok": "yes"}

    return writes


def _api_routes(app: FastAPI) -> set[tuple[str, str]]:
    """Every (method, path template) under `/api`: the schema's paths, plus routes it hides.

    FastAPI keeps included routers lazy, so the schema is the way to list their routes; routes
    declared with `include_in_schema=False` are found among the app's own routes.
    """
    app.openapi_schema = None  # routes were added after the schema was first built
    found = {
        (method.upper(), path) for path, item in app.openapi()["paths"].items() for method in item
    }
    for route in app.routes:
        if isinstance(route, APIRoute):
            found |= {(method, route.path) for method in route.methods or ()}
    return {(method, path) for method, path in found if path.startswith("/api")}


def test_every_route_outside_the_allow_list_refuses_an_anonymous_caller(
    api: TestClient, app: FastAPI
):
    _add_throwaway_routes(app)
    routes = _api_routes(app)
    assert {("GET", "/api/session"), ("DELETE", "/api/session"), ("GET", "/api/zzz-read")} <= routes
    assert {("GET", "/api/openapi.json"), ("POST", "/api/zzz-write")} <= routes
    for method, template in sorted(routes - PUBLIC_ROUTES):
        path = re.sub(r"\{[^}]+\}", "x", template)
        headers = {"Origin": ORIGIN} if method in UNSAFE else {}
        response = api.request(method, path, headers=headers)
        assert response.status_code == 401, f"{method} {template} answered {response.status_code}"


def test_the_allow_list_is_exactly_health_and_login():
    assert {("GET", "/api/health"), ("POST", "/api/session")} == PUBLIC_ROUTES


def test_health_is_public(api: TestClient):
    assert api.get("/api/health").status_code == 200


def test_an_unknown_api_path_is_404_not_a_hint(api: TestClient):
    assert api.get("/api/nothing-here").status_code == 404


def test_a_new_route_is_private_by_default_and_a_write_needs_csrf_and_origin(
    api: TestClient, app: FastAPI
):
    writes = _add_throwaway_routes(app)
    assert api.get("/api/zzz-read").status_code == 401
    token = _login(api)
    assert api.get("/api/zzz-read").json() == {"secret": "data"}

    for headers in (
        {},
        {"Origin": ORIGIN},
        {"X-CSRF-Token": token},
        {"Origin": ORIGIN, "X-CSRF-Token": "wrong"},
        {"Origin": "null", "X-CSRF-Token": token},
        {"Origin": "http://localhost:8000.evil.com", "X-CSRF-Token": token},
        {"Origin": "http://evil.example", "X-CSRF-Token": token},
    ):
        assert api.post("/api/zzz-write", headers=headers).status_code == 403, headers
    assert writes == []
    assert (
        api.post("/api/zzz-write", headers={"Origin": ORIGIN, "X-CSRF-Token": token}).status_code
        == 200
    )
    assert writes == ["written"]


def test_a_csrf_token_from_another_session_is_refused(api: TestClient, app: FastAPI):
    writes = _add_throwaway_routes(app)
    other = _login(api)
    mine = _login(api)  # a second login: the cookie jar now holds this session
    headers = {"Origin": ORIGIN, "X-CSRF-Token": other}
    assert api.post("/api/zzz-write", headers=headers).status_code == 403
    assert writes == []
    assert api.post("/api/zzz-write", headers={**headers, "X-CSRF-Token": mine}).status_code == 200


def test_every_api_response_is_marked_no_store(api: TestClient):
    assert api.get("/api/health").headers["cache-control"] == "no-store"
    assert api.get("/api/session").headers["cache-control"] == "no-store"  # also the 401
    assert api.get("/api/nothing-here").headers["cache-control"] == "no-store"
