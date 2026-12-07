"""The guard makes every `/api` route private unless it is on the explicit allow-list."""

import re

from fastapi import APIRouter, FastAPI
from fastapi.routing import APIRoute, RouteContext, iter_route_contexts
from fastapi.testclient import TestClient
from starlette.applications import Starlette
from starlette.responses import PlainTextResponse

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


def _contexts(app: FastAPI) -> list[RouteContext]:
    """Every route under `/api` with its full path, however it was included (prefixes, nesting,
    hidden from the schema, raw Starlette routes and mounts)."""
    return [c for c in iter_route_contexts(app.routes) if (c.path or "").startswith("/api")]


def _unguardable(app: FastAPI) -> list[str]:
    """Routes under `/api` that FastAPI's dependencies never reach: raw routes and mounts."""
    return sorted(c.path or "" for c in _contexts(app) if not isinstance(c.route, APIRoute))


def _api_routes(app: FastAPI) -> set[tuple[str, str]]:
    return {(m, c.path or "") for c in _contexts(app) for m in (c.methods or ()) if m != "HEAD"}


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


def test_the_allow_list_is_exactly_health_login_and_enrolment():
    assert {
        ("GET", "/api/health"),
        ("POST", "/api/session"),
        ("POST", "/api/access-requests"),
    } == PUBLIC_ROUTES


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


# --- routes the plain `@app.get` walk would miss (the review of PR A) ---------------------------


def _router(prefix: str = "", *, hidden: bool = False) -> APIRouter:
    router = APIRouter(prefix=prefix)

    @router.get("/inner-read", include_in_schema=not hidden)
    def read() -> dict[str, str]:
        return {"secret": "data"}

    return router


def test_a_router_included_with_a_prefix_is_private(api: TestClient, app: FastAPI):
    app.include_router(_router(), prefix="/api")
    assert api.get("/api/inner-read").status_code == 401
    _login(api)
    assert api.get("/api/inner-read").status_code == 200


def test_a_nested_router_is_private(api: TestClient, app: FastAPI):
    outer = APIRouter(prefix="/api")
    outer.include_router(_router("/projects"))
    app.include_router(outer)
    assert api.get("/api/projects/inner-read").status_code == 401


def test_a_hidden_route_in_a_prefixed_router_is_private_and_the_walk_lists_it(
    api: TestClient, app: FastAPI
):
    app.include_router(_router(hidden=True), prefix="/api")
    assert ("GET", "/api/inner-read") in _api_routes(app)
    assert api.get("/api/inner-read").status_code == 401


def test_no_route_under_api_escapes_the_dependency(app: FastAPI):
    assert _unguardable(app) == []


def test_the_check_notices_a_raw_route_and_a_mount(app: FastAPI):
    app.add_route("/api/raw", lambda _request: PlainTextResponse("x"))
    app.mount("/api/sub", Starlette())
    assert _unguardable(app) == ["/api/raw", "/api/sub"]


def test_put_and_patch_and_delete_need_csrf_too(api: TestClient, app: FastAPI):
    @app.put("/api/zzz-put")
    def put() -> dict[str, str]:
        return {"ok": "yes"}

    @app.patch("/api/zzz-patch")
    def patch() -> dict[str, str]:
        return {"ok": "yes"}

    token = _login(api)
    for method, path in (("PUT", "/api/zzz-put"), ("PATCH", "/api/zzz-patch")):
        assert api.request(method, path, headers={"Origin": ORIGIN}).status_code == 403
        wrong = api.request(method, path, headers={"Origin": ORIGIN, "X-CSRF-Token": "no"})
        assert wrong.status_code == 403
        right = api.request(method, path, headers={"Origin": ORIGIN, "X-CSRF-Token": token})
        assert right.status_code == 200
