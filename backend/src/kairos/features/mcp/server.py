"""The `/mcp` endpoint: the SDK's Streamable HTTP server behind `McpAuthMiddleware`.

Stateless (no `Mcp-Session-Id`, ADR-0005): each request is served on its own, so the actor in
`current_actor` is always the caller's. The SDK's own DNS-rebinding check is off because the app
already validates `Host` (trusted hosts) and `Origin` (here), the same way for every door.
"""

from collections.abc import Callable
from contextlib import AbstractAsyncContextManager
from dataclasses import dataclass
from typing import Any, cast

from mcp.server.context import CallNext, HandlerResult, ServerRequestContext
from mcp.server.mcpserver import MCPServer
from mcp.server.transport_security import TransportSecuritySettings
from starlette.responses import JSONResponse
from starlette.types import ASGIApp, Receive, Scope, Send

from kairos import __version__
from kairos.features.mcp.auth import McpAuthMiddleware, current_actor
from kairos.features.mcp.results import visible_tools
from kairos.features.tokens.service import TokenService

MCP_PATH = "/mcp"


@dataclass(frozen=True)
class McpMount:
    """What `create_app` needs: the ASGI app to serve at `/mcp` and the SDK's lifespan."""

    entry: ASGIApp
    lifespan: Callable[[], AbstractAsyncContextManager[object]]


async def _show_only_allowed_tools(
    ctx: ServerRequestContext[Any, Any], call_next: CallNext
) -> HandlerResult:
    """Filter `tools/list` by who is asking (a convenience: the domain refuses, not this)."""
    result = await call_next(ctx)
    if ctx.method != "tools/list" or result is None:
        return result
    actor = current_actor.get(None)

    def shown(names: list[str]) -> set[str]:
        return set(visible_tools(actor, names)) if actor is not None else set()

    if isinstance(result, dict):
        as_dicts = cast(list[dict[str, Any]], result.get("tools", []))
        allowed = shown([str(t["name"]) for t in as_dicts])
        return {**result, "tools": [t for t in as_dicts if t["name"] in allowed]}
    as_models = cast(list[Any], getattr(result, "tools", []))
    allowed = shown([str(t.name) for t in as_models])
    return result.model_copy(update={"tools": [t for t in as_models if t.name in allowed]})


def build_mcp_app(
    tokens: Callable[[], TokenService],
    allowed_origins: Callable[[], list[str]],
    register: Callable[[MCPServer], None] = lambda _server: None,
) -> McpMount:
    """Build the server, let `register` add the tools, and wrap it in the door."""
    server = MCPServer("kairos", version=__version__)
    server.middleware.append(_show_only_allowed_tools)
    register(server)
    inner = server.streamable_http_app(
        streamable_http_path="/",
        stateless_http=True,
        transport_security=TransportSecuritySettings(enable_dns_rebinding_protection=False),
    )

    async def sdk(scope: Scope, receive: Receive, send: Send) -> None:
        """Only `/mcp` itself is the endpoint; the SDK serves it at its own root."""
        if scope["path"].rstrip("/") != MCP_PATH:
            response = JSONResponse({"code": "not_found", "message": "Not found."}, 404)
            await response(scope, receive, send)
            return
        await inner({**scope, "path": "/", "root_path": ""}, receive, send)

    return McpMount(
        McpAuthMiddleware(sdk, tokens, allowed_origins),
        lambda: inner.router.lifespan_context(inner),
    )
