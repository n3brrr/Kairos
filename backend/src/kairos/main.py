"""Application factory. Run with `uvicorn kairos.main:create_app --factory`."""

from collections.abc import AsyncGenerator, Awaitable, Callable
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any

from fastapi import Depends, FastAPI, HTTPException, Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from mcp.server.mcpserver import MCPServer
from starlette.middleware.trustedhost import TrustedHostMiddleware
from starlette.routing import Route

from kairos import __version__
from kairos.adapters.db.engine import make_engine
from kairos.adapters.db.migrate import upgrade
from kairos.adapters.http.errors import Refused, handle_refused
from kairos.adapters.runtime import Clock, system_clock, uuid_ids
from kairos.config import Settings
from kairos.features.access.api import router as access_router
from kairos.features.access.service import AccessService
from kairos.features.approvals.api import router as approvals_router
from kairos.features.auth.api import router as session_router
from kairos.features.auth.guard import COOKIE_NAME, ApiError, guard
from kairos.features.auth.hasher import PasswordHasher
from kairos.features.auth.service import AuthService
from kairos.features.health.api import router as health_router
from kairos.features.history.api import check_router as history_check_router
from kairos.features.history.api import router as history_router
from kairos.features.history.queries import HistoryQueries
from kairos.features.mcp.agent_tools import register_agent_tools
from kairos.features.mcp.orchestrator_tools import register_orchestrator_tools
from kairos.features.mcp.server import MCP_PATH, build_mcp_app
from kairos.features.mcp.services import McpServices
from kairos.features.registry.api import router as registry_router
from kairos.features.registry.queries import RegistryQueries
from kairos.features.registry.service import RegistryService
from kairos.features.tasks.api import router as tasks_router
from kairos.features.tasks.queries import TaskQueries
from kairos.features.tasks.service import TaskService
from kairos.features.tokens.api import router as tokens_router
from kairos.features.tokens.service import TokenService

# First path segments the SPA fallback must never answer for: the backend's own routes, and
# the build assets (a missing hashed asset must be a 404, never the index page).
_RESERVED_SEGMENTS = frozenset({"api", "mcp", "assets"})


def create_app(
    settings: Settings | None = None,
    *,
    hasher: PasswordHasher | None = None,
    clock: Clock = system_clock,
    extra_mcp_tools: Callable[[MCPServer], None] = lambda _server: None,
) -> FastAPI:
    """Build the app. `hasher`, `clock` and `extra_mcp_tools` are replaced only by tests."""
    settings = settings or Settings()

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncGenerator[None]:
        """Open the database, bring it to the latest schema and build the use cases."""
        settings.data_dir.mkdir(parents=True, exist_ok=True)
        engine = make_engine(settings.database_path)
        upgrade(engine)
        app.state.engine = engine
        app.state.new_id = uuid_ids
        app.state.tasks = TaskService(engine, clock, uuid_ids)
        app.state.registry = RegistryService(engine, clock, uuid_ids)
        app.state.queries = TaskQueries(engine)
        app.state.registry_queries = RegistryQueries(engine)
        app.state.history_queries = HistoryQueries(engine)
        app.state.auth = AuthService(engine, clock, uuid_ids, hasher or PasswordHasher())
        app.state.tokens = TokenService(engine, clock, uuid_ids)
        app.state.access = AccessService(engine, clock, uuid_ids)
        try:
            async with mcp_mount.lifespan():
                yield
        finally:
            engine.dispose()

    def mcp_services() -> McpServices:
        return McpServices(
            app.state.tasks,
            app.state.registry,
            app.state.queries,
            app.state.registry_queries,
            app.state.access,
            app.state.new_id,
        )

    def register_mcp_tools(server: MCPServer) -> None:
        register_agent_tools(server, mcp_services)
        register_orchestrator_tools(server, mcp_services)
        extra_mcp_tools(server)

    mcp_mount = build_mcp_app(
        lambda: app.state.tokens, lambda: settings.allowed_origins, register_mcp_tools
    )

    # The interactive docs are off and the schema is served by a guarded route below; `guard` is
    # an app-wide dependency, so every `/api` route is private unless it is on the allow-list.
    app = FastAPI(
        title="Kairos",
        version=__version__,
        lifespan=lifespan,
        dependencies=[Depends(guard)],
        docs_url=None,
        redoc_url=None,
        openapi_url=None,
    )
    app.state.settings = settings
    app.add_middleware(TrustedHostMiddleware, allowed_hosts=settings.allowed_hosts)
    app.add_exception_handler(ApiError, _api_error)
    app.add_exception_handler(Refused, handle_refused)
    app.add_exception_handler(RequestValidationError, _invalid_request)

    @app.middleware("http")
    async def no_store(
        request: Request, call_next: Callable[[Request], Awaitable[Response]]
    ) -> Response:
        response = await call_next(request)
        if request.url.path.startswith("/api"):
            response.headers["Cache-Control"] = "no-store"
        return response

    @app.get("/api/openapi.json", include_in_schema=False)
    def openapi_schema() -> dict[str, Any]:
        return app.openapi()

    app.include_router(health_router)
    app.include_router(session_router)
    app.include_router(tasks_router)
    app.include_router(approvals_router)
    app.include_router(registry_router)
    app.include_router(history_router)
    app.include_router(history_check_router)
    app.include_router(tokens_router)
    app.include_router(access_router)
    # `/mcp` is outside the `/api` guard: its own door (`McpAuthMiddleware`) wraps it. A mount only
    # matches `/mcp/...`, so the exact path needs its own route.
    app.router.routes.append(Route(MCP_PATH, endpoint=mcp_mount.entry))
    app.mount(MCP_PATH, mcp_mount.entry)
    # The SPA catch-all matches every GET, so it must be registered after every other route.
    if settings.static_dir is not None and (settings.static_dir / "index.html").is_file():
        _serve_spa(app, settings.static_dir)
    return app


def _api_error(_request: Request, exc: Exception) -> JSONResponse:
    assert isinstance(exc, ApiError)
    response = JSONResponse(
        {"code": exc.code, "message": exc.message}, status_code=exc.status, headers=exc.headers
    )
    if exc.clear_cookie:
        response.delete_cookie(COOKIE_NAME, path="/")
    return response


def _invalid_request(_request: Request, exc: Exception) -> JSONResponse:
    """A 422 that names the bad fields but never repeats what was sent (it may be a password)."""
    assert isinstance(exc, RequestValidationError)
    errors = [{"loc": list(e["loc"]), "msg": e["msg"], "type": e["type"]} for e in exc.errors()]
    return JSONResponse(
        {"code": "invalid_request", "message": "The request is not valid.", "errors": errors},
        status_code=422,
    )


def _serve_spa(app: FastAPI, static_dir: Path) -> None:
    root = static_dir.resolve()
    index = root / "index.html"
    assets = root / "assets"
    if assets.is_dir():
        app.mount("/assets", StaticFiles(directory=assets), name="assets")

    @app.get("/{full_path:path}", include_in_schema=False)
    def spa(full_path: str) -> FileResponse:
        if full_path.split("/", 1)[0] in _RESERVED_SEGMENTS:
            raise HTTPException(status_code=404)
        return FileResponse(_existing_file(root, full_path) or index)


def _existing_file(root: Path, relative: str) -> Path | None:
    """Return the file at `relative` inside `root`, or None if there is none or it escapes."""
    try:
        candidate = (root / relative).resolve()
        return candidate if candidate.is_relative_to(root) and candidate.is_file() else None
    except OSError, ValueError:  # for example a NUL byte, which POSIX refuses to resolve
        return None
