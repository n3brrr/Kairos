"""The door of `/mcp`: a bearer token on every request, verified by the server (design §6.1).

Identity is never read from the client. The middleware turns the token into an `Actor` through
`TokenService.authenticate` on **every** request and keeps it in a `ContextVar` for the tools to
read; Claude Code sends no session id, so nothing is remembered between requests (ADR-0005).
Anything but a valid token is refused before the SDK sees the request.
"""

from collections.abc import Callable
from contextvars import ContextVar

import anyio.to_thread
from sqlalchemy.exc import OperationalError
from starlette.datastructures import Headers, MutableHeaders
from starlette.responses import JSONResponse
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from kairos.domain.actor import Actor
from kairos.features.tokens.service import TokenService

current_actor: ContextVar[Actor] = ContextVar("kairos_mcp_actor")
"""The actor of the request being served; set by `McpAuthMiddleware`, read by the tools."""

_BEARER = "Bearer "


class McpAuthMiddleware:
    def __init__(
        self,
        app: ASGIApp,
        tokens: Callable[[], TokenService],
        allowed_origins: Callable[[], list[str]],
    ) -> None:
        self._app = app
        self._tokens = tokens
        self._allowed_origins = allowed_origins

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":  # websockets and the like are not part of MCP over HTTP
            if scope["type"] == "websocket":
                await send({"type": "websocket.close", "code": 1008})
            return
        outcome = await self._outcome(Headers(scope=scope))
        if isinstance(outcome, JSONResponse):
            await outcome(scope, receive, send)
            return
        reset = current_actor.set(outcome)
        try:
            await self._app(scope, receive, _no_store(send))
        finally:
            current_actor.reset(reset)

    async def _outcome(self, headers: Headers) -> Actor | JSONResponse:
        """The actor of a valid request, or the response that refuses it."""
        origin = headers.get("origin")
        if origin is not None and origin not in self._allowed_origins():
            return _problem(403, "bad_origin", "This request does not come from a Kairos client.")
        values = headers.getlist("authorization")
        if len(values) != 1 or not values[0].startswith(_BEARER):
            return _unauthenticated()
        try:
            actor = await anyio.to_thread.run_sync(
                self._tokens().authenticate, values[0][len(_BEARER) :]
            )
        except OperationalError:  # the database is busy: tell the client to try again
            return _problem(503, "unavailable", "Kairos is busy. Try again.", {"Retry-After": "1"})
        return actor if actor is not None else _unauthenticated()


def _problem(
    status: int, code: str, message: str, headers: dict[str, str] | None = None
) -> JSONResponse:
    return JSONResponse(
        {"code": code, "message": message},
        status_code=status,
        headers={"Cache-Control": "no-store", **(headers or {})},
    )


def _unauthenticated() -> JSONResponse:
    return _problem(
        401, "unauthenticated", "A valid agent token is required.", {"WWW-Authenticate": "Bearer"}
    )


def _no_store(send: Send) -> Send:
    async def wrapped(message: Message) -> None:
        if message["type"] == "http.response.start":
            MutableHeaders(scope=message)["Cache-Control"] = "no-store"
        await send(message)

    return wrapped
