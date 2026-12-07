"""Default deny for `/api`: a route is private unless it is on the explicit allow-list.

`guard` is installed once as an app-wide dependency, so a route added later without a thought for
authentication is protected anyway. FastAPI dependencies reach only `APIRoute`s: a raw Starlette
route or a mount under `/api` would escape, and `tests/auth/test_guard.py` fails if one exists.
Unsafe methods also need an allowed `Origin` and the session's CSRF token (slice 3 design §5.4,
§5.5).
"""

from collections.abc import Mapping
from typing import Annotated

from fastapi import Depends, Request

from kairos.domain.actor import Actor, ActorKind
from kairos.features.auth.repository import OWNER_ID
from kairos.features.auth.service import AuthService

COOKIE_NAME = "kairos_session"
CSRF_HEADER = "X-CSRF-Token"
LOGIN_ROUTE = ("POST", "/api/session")
ENROL_ROUTE = ("POST", "/api/access-requests")
PUBLIC_ROUTES = frozenset({("GET", "/api/health"), LOGIN_ROUTE, ENROL_ROUTE})
_UNSAFE_METHODS = frozenset({"POST", "PUT", "PATCH", "DELETE"})


class ApiError(Exception):
    """A refusal the HTTP layer turns into `{code, message}` with a status."""

    def __init__(
        self,
        status: int,
        code: str,
        message: str,
        *,
        headers: Mapping[str, str] | None = None,
        clear_cookie: bool = False,
    ) -> None:
        super().__init__(message)
        self.status = status
        self.code = code
        self.message = message
        self.headers = dict(headers or {})
        self.clear_cookie = clear_cookie


def _check_origin(request: Request) -> None:
    allowed: list[str] = request.app.state.settings.allowed_origins
    if request.headers.get("origin") not in allowed:
        raise ApiError(403, "bad_origin", "This request does not come from the Kairos page.")


def guard(request: Request) -> None:
    """Authenticate `/api` requests; the SPA and the allow-listed routes pass untouched."""
    # The path that was actually requested, never `scope["route"].path`: for a router included
    # with a prefix that is the route's own path without the prefix, and it would pass as public.
    path: str = request.scope["path"]
    if not path.startswith("/api"):
        return
    key = (request.method, path)
    if key == LOGIN_ROUTE:
        _check_origin(request)
        return
    if key == ENROL_ROUTE:
        # A terminal sends no `Origin`; a browser always does on a cross-site write. So no web
        # page can file a request on the owner's behalf (ADR-0009).
        if "origin" in request.headers:
            raise ApiError(403, "bad_origin", "A web page cannot ask for access.")
        return
    if key in PUBLIC_ROUTES:
        return
    auth: AuthService = request.app.state.auth
    session = auth.authenticate(request.cookies.get(COOKIE_NAME, ""))
    if session is None:
        raise ApiError(401, "unauthenticated", "Log in first.", clear_cookie=True)
    if request.method in _UNSAFE_METHODS:
        _check_origin(request)
        if not auth.csrf_ok(session, request.headers.get(CSRF_HEADER, "")):
            raise ApiError(403, "bad_csrf_token", "The CSRF token is missing or wrong.")
    request.state.session = session


def owner_actor() -> Actor:
    """REST acts only as the owner: agents come in through MCP."""
    return Actor(ActorKind.OWNER, OWNER_ID)


OwnerActor = Annotated[Actor, Depends(owner_actor)]
"""The parameter type of a route: the owner, the only actor REST has."""
