import threading
import time
from collections.abc import Awaitable, Callable, Iterator
from pathlib import Path
from typing import Any

import anyio
import httpx2
import pytest
import uvicorn
from fastapi import FastAPI
from fastapi.testclient import TestClient
from mcp import Client
from mcp.client.streamable_http import streamable_http_client

from kairos.config import Settings
from kairos.domain.actor import Actor, ActorKind, AgentProfile
from kairos.domain.decision import Rejected
from kairos.domain.model import Criterion, Task
from kairos.domain.registry import Project
from kairos.domain.status import Status
from kairos.features.auth.hasher import PasswordHasher
from kairos.features.tokens.service import Issued
from kairos.main import create_app

ORIGIN = "http://localhost:8000"
PASSWORD = "correct horse battery"
OWNER = Actor(ActorKind.OWNER, "owner")


@pytest.fixture
def app(tmp_path: Path) -> FastAPI:
    hasher = PasswordHasher(time_cost=1, memory_cost=8, parallelism=1)
    return create_app(Settings(data_dir=tmp_path / "data"), hasher=hasher)


@pytest.fixture
def web(app: FastAPI) -> Iterator[TestClient]:
    """Plain HTTP against the running app (the lifespan has run): raw requests to `/mcp`."""
    with TestClient(app, base_url=ORIGIN) as client:
        app.state.auth.create_owner(PASSWORD)
        yield client


@pytest.fixture
def live(app: FastAPI) -> Iterator[str]:
    """The app served by a real uvicorn on a free port, so a real MCP client can connect."""
    server = uvicorn.Server(
        uvicorn.Config(app, host="127.0.0.1", port=0, log_level="warning", lifespan="on")
    )
    thread = threading.Thread(target=server.run, daemon=True)
    thread.start()
    deadline = time.monotonic() + 15
    while not server.started and time.monotonic() < deadline:
        time.sleep(0.02)
    assert server.started, "the test server did not start"
    port = server.servers[0].sockets[0].getsockname()[1]
    app.state.auth.create_owner(PASSWORD)
    yield f"http://127.0.0.1:{port}"
    server.should_exit = True
    thread.join(timeout=15)


def register(
    app: FastAPI,
    agent_id: str,
    kind: ActorKind = ActorKind.AGENT,
    task_types: frozenset[str] = frozenset({"chore"}),
    projects: frozenset[str] = frozenset({"p1"}),
    queue_limit: int = 3,
) -> None:
    profile = AgentProfile(agent_id, kind, task_types, projects, queue_limit)
    result = app.state.registry.register_agent(OWNER, profile)
    assert not isinstance(result, Rejected), result


def issue(app: FastAPI, agent_id: str, via: str | None = None) -> str:
    """A token secret for an agent that already has a profile."""
    result = app.state.tokens.issue(OWNER, agent_id, via)
    assert isinstance(result, Issued), result
    return result.secret


def revoke_all(app: FastAPI) -> None:
    tokens = app.state.tokens.list_tokens(OWNER)
    for token in tokens:
        app.state.tokens.revoke(OWNER, token.id)


def with_client[T](
    base_url: str,
    token: str,
    use: Callable[[Client], Awaitable[T]],
    extra_headers: dict[str, str] | None = None,
) -> T:
    """Run `use` with a real MCP client connected to `/mcp` with this bearer token."""

    async def run() -> T:
        headers = {**(extra_headers or {}), "Authorization": f"Bearer {token}"}
        http = httpx2.AsyncClient(headers=headers)
        async with http, Client(streamable_http_client(f"{base_url}/mcp", http_client=http)) as c:
            return await use(c)

    return anyio.run(run)


def tool_names(base_url: str, token: str) -> list[str]:
    async def use(client: Client) -> list[str]:
        return [tool.name for tool in (await client.list_tools()).tools]

    return with_client(base_url, token, use)


def call(
    base_url: str,
    token: str,
    name: str,
    _headers: dict[str, str] | None = None,
    **arguments: Any,
) -> Any:
    """Call one tool and return the SDK's result object (errors come back in `is_error`)."""

    async def use(client: Client) -> Any:
        return await client.call_tool(name, arguments)

    return with_client(base_url, token, use, _headers)


def make_task(
    app: FastAPI,
    task_id: str,
    agent_id: str | None = None,
    status: Status = Status.READY,
) -> None:
    """A task with one criterion in `p1`: ready, assigned to `agent_id`, then moved to `status`."""
    registry, tasks = app.state.registry, app.state.tasks
    if not any(p.id == "p1" for p in app.state.registry_queries.list_projects(OWNER)):
        created = registry.create_project(OWNER, Project("p1", "Kairos", "Development"))
        assert not isinstance(created, Rejected), created
    draft = Task(
        id=task_id,
        title=f"Task {task_id}",
        type="chore",
        project_id="p1",
        created_by="owner",
        criteria=(Criterion("c1", "It works"),),
    )
    assert not isinstance(tasks.create_task(OWNER, draft), Rejected)
    assert not isinstance(tasks.move_task(OWNER, task_id, Status.READY), Rejected)
    if agent_id is not None:
        assigned = tasks.assign_task(OWNER, task_id, agent_id)
        assert not isinstance(assigned, Rejected), assigned
    if status is not Status.READY:
        moved = tasks.move_task(OWNER, task_id, status, override_reason="a test setup")
        assert not isinstance(moved, Rejected), moved
