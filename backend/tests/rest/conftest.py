import json as jsonlib
from collections.abc import Iterator
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from httpx2 import Response
from sqlalchemy import text

from kairos.config import Settings
from kairos.features.auth.hasher import PasswordHasher
from kairos.main import create_app

ORIGIN = "http://localhost:8000"
PASSWORD = "correct horse battery"


@dataclass
class Api:
    """A client logged in as the owner: it sends the cookie, the Origin and the CSRF token."""

    app: FastAPI
    client: TestClient
    csrf: str

    def get(self, path: str, **params: Any) -> Response:
        return self.client.get(path, params=params)

    def post(self, path: str, json: object = None, *, csrf: bool = True) -> Response:
        headers = {"Origin": ORIGIN, "Content-Type": "application/json"}
        if csrf:
            headers["X-CSRF-Token"] = self.csrf
        # Serialized by hand, ASCII-escaped like a browser's `JSON.stringify` output would be
        # read: the test client cannot encode a lone surrogate itself.
        content = None if json is None else jsonlib.dumps(json)
        return self.client.post(path, content=content, headers=headers)

    def patch(self, path: str, json: object = None, *, csrf: bool = True) -> Response:
        headers = {"Origin": ORIGIN, "Content-Type": "application/json"}
        if csrf:
            headers["X-CSRF-Token"] = self.csrf
        content = None if json is None else jsonlib.dumps(json)
        return self.client.patch(path, content=content, headers=headers)

    def event_count(self) -> int:
        with self.app.state.engine.connect() as conn:
            return conn.execute(text("SELECT count(*) FROM events")).scalar_one()


@pytest.fixture
def app(tmp_path: Path) -> FastAPI:
    hasher = PasswordHasher(time_cost=1, memory_cost=8, parallelism=1)
    return create_app(Settings(data_dir=tmp_path / "data"), hasher=hasher)


@pytest.fixture
def api(app: FastAPI) -> Iterator[Api]:
    with TestClient(app, base_url=ORIGIN) as client:
        app.state.auth.create_owner(PASSWORD)
        login = client.post("/api/session", json={"password": PASSWORD}, headers={"Origin": ORIGIN})
        assert login.status_code == 200
        yield Api(app, client, login.json()["csrf_token"])


@pytest.fixture
def project(api: Api) -> str:
    """A project the owner created through the API."""
    response = api.post("/api/projects", {"id": "p1", "title": "Kairos", "area": "Development"})
    assert response.status_code == 200, response.text
    return "p1"


def task_body(**fields: object) -> dict[str, object]:
    body: dict[str, object] = {
        "title": "Write the docs",
        "type": "chore",
        "project_id": "p1",
        "criteria": [{"id": "c1", "text": "The docs build"}],
    }
    return {**body, **fields}


@pytest.fixture
def task_id(api: Api, project: str) -> str:
    """A task in the backlog with one acceptance criterion."""
    response = api.post("/api/tasks", task_body())
    assert response.status_code == 200, response.text
    return response.json()["id"]


@pytest.fixture
def task_in_review(api: Api, task_id: str) -> str:
    """A task the owner pushed to review past the gates, so a delivery request is pending."""
    assert api.post(f"/api/tasks/{task_id}/move", {"to": "ready"}).status_code == 200
    assert api.post(f"/api/tasks/{task_id}/move", {"to": "in_progress"}).status_code == 200
    moved = api.post(
        f"/api/tasks/{task_id}/move", {"to": "in_review", "override_reason": "Manual test."}
    )
    assert moved.status_code == 200, moved.text
    return task_id
