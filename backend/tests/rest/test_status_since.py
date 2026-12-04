"""When each thing happened, as the owner's reads say it: derived from the event log."""

from collections.abc import Callable
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from pathlib import Path

import pytest
from fastapi import FastAPI

from kairos.config import Settings
from kairos.domain.actor import Actor, ActorKind, AgentProfile
from kairos.domain.proposals import Proposed
from kairos.domain.registry import Epic, Project
from kairos.features.auth.hasher import PasswordHasher
from kairos.features.tasks.api import task_response
from kairos.main import create_app

from .conftest import Api, task_body

START = datetime(2026, 12, 1, 9, 0, tzinfo=UTC)
OWNER = Actor(ActorKind.OWNER, "owner")


@dataclass
class Clock:
    now: datetime = START

    def __call__(self) -> datetime:
        return self.now

    def at(self, minutes: int) -> str:
        self.now = START + timedelta(minutes=minutes)
        return self.now.isoformat().replace("+00:00", "Z")


@pytest.fixture
def clock() -> Clock:
    return Clock()


@pytest.fixture
def app(tmp_path: Path, clock: Callable[[], datetime]) -> FastAPI:
    hasher = PasswordHasher(time_cost=1, memory_cost=8, parallelism=1)
    return create_app(Settings(data_dir=tmp_path / "data"), hasher=hasher, clock=clock)


def since(api: Api, task_id: str) -> str | None:
    one = api.get(f"/api/tasks/{task_id}").json()["status_since"]
    listed = {t["id"]: t["status_since"] for t in api.get("/api/tasks").json()}
    assert listed[task_id] == one
    return one


def test_a_new_task_has_been_in_its_status_since_it_was_created(
    api: Api, project: str, clock: Clock
):
    created = clock.at(1)
    task_id = api.post("/api/tasks", task_body()).json()["id"]
    clock.at(9)
    assert since(api, task_id) == created


def test_it_is_the_latest_move_and_an_edit_or_a_comment_does_not_change_it(
    api: Api, task_id: str, app: FastAPI, clock: Clock
):
    first = clock.at(5)
    api.post(f"/api/tasks/{task_id}/move", {"to": "ready"})
    assert since(api, task_id) == first
    second = clock.at(7)
    api.post(f"/api/tasks/{task_id}/move", {"to": "in_progress"})
    clock.at(8)
    app.state.tasks.comment(OWNER, task_id, "Still on it.")
    assert since(api, task_id) == second


def test_a_project_or_an_epic_with_the_same_id_does_not_count(
    api: Api, project: str, app: FastAPI, clock: Clock
):
    created = clock.at(1)
    assert api.post("/api/tasks", task_body(id="same")).status_code == 200
    clock.at(2)
    app.state.registry.create_project(OWNER, Project("same", "Twin", "x"))
    app.state.registry.create_epic(OWNER, Epic("other", "p1", "Epic"))
    assert since(api, "same") == created


def test_other_answers_leave_it_empty(api: Api, task_id: str, app: FastAPI):
    moved = api.post(f"/api/tasks/{task_id}/move", {"to": "ready"})
    assert moved.json()["status_since"] is None
    assert task_response(app.state.queries.get_task(OWNER, task_id)).status_since is None


def test_a_pending_request_says_when_it_was_asked_and_a_second_one_the_newer_time(
    api: Api, task_in_review: str, clock: Clock
):
    [first] = api.get("/api/approvals").json()
    assert first["requested_at"] == START.isoformat().replace("+00:00", "Z")
    api.post(f"/api/approvals/{task_in_review}/resolve", {"approve": False, "note": "No."})
    api.post(f"/api/tasks/{task_in_review}/move", {"to": "in_progress"})
    later = clock.at(30)
    api.post(f"/api/tasks/{task_in_review}/move", {"to": "in_review", "override_reason": "Again."})
    [second] = api.get("/api/approvals").json()
    assert second["requested_at"] == later


def test_a_cancellation_request_carries_its_time(
    api: Api, task_id: str, app: FastAPI, clock: Clock
):
    app.state.registry.register_agent(
        OWNER,
        AgentProfile("a1", ActorKind.AGENT, frozenset({"chore"}), frozenset({"p1"}), 2),
    )
    api.post(f"/api/tasks/{task_id}/move", {"to": "ready"})
    app.state.tasks.assign_task(OWNER, task_id, "a1")
    asked = clock.at(12)
    agent = Actor(ActorKind.AGENT, "a1")
    app.state.tasks.request_cancellation(agent, task_id, "Duplicate.")
    [request] = api.get("/api/approvals").json()
    assert request["kind"] == "cancellation" and request["requested_at"] == asked


def test_a_proposal_carries_its_time(api: Api, project: str, app: FastAPI, clock: Clock):
    app.state.registry.register_agent(
        OWNER,
        AgentProfile("o1", ActorKind.ORCHESTRATOR, frozenset(), frozenset({"p1"}), 1),
    )
    asked = clock.at(3)
    proposed = app.state.registry.propose_open_project(
        Actor(ActorKind.ORCHESTRATOR, "o1"), Project("p9", "New", "x"), "Why.", ()
    )
    assert isinstance(proposed, Proposed)
    clock.at(4)
    [listed] = api.get("/api/proposals").json()
    assert listed["requested_at"] == asked
    resolved = api.post(f"/api/proposals/{listed['id']}/resolve", {"approve": True})
    assert resolved.json()["requested_at"] is None
