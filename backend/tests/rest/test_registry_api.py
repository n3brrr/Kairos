"""`/api/projects`, `/api/epics`, `/api/agents` and `/api/proposals`."""

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from kairos.domain.actor import Actor, ActorKind
from kairos.domain.proposals import Proposed
from kairos.domain.registry import Project

from .conftest import ORIGIN, Api, task_body

AGENT = {
    "id": "a1",
    "kind": "agent",
    "allowed_task_types": ["bug", "chore"],
    "allowed_project_ids": ["p1"],
    "queue_limit": 2,
}


def test_the_owner_creates_and_lists_projects(api: Api):
    created = api.post("/api/projects", {"id": "p1", "title": " Kairos ", "area": "Development"})
    assert created.status_code == 200
    assert created.json() == {
        "id": "p1",
        "title": "Kairos",
        "area": "Development",
        "status": "active",
    }
    api.post("/api/projects", {"id": "p2", "title": "Other", "area": "Personal"})
    assert [p["id"] for p in api.get("/api/projects").json()] == ["p1", "p2"]


def test_a_duplicate_project_is_a_409_and_blank_fields_a_422(api: Api, project: str):
    body = {"id": "p1", "title": "Again", "area": "x"}
    assert api.post("/api/projects", body).status_code == 409
    assert api.post("/api/projects", {**body, "id": "p9", "area": " "}).status_code == 422
    assert api.post("/api/projects", {**body, "id": "bad id"}).status_code == 422


def test_the_owner_changes_a_projects_status(api: Api, project: str):
    response = api.post("/api/projects/p1/status", {"status": "paused"})
    assert response.status_code == 200 and response.json()["status"] == "paused"
    assert api.get("/api/projects").json()[0]["status"] == "paused"
    assert api.post("/api/projects/nope/status", {"status": "paused"}).status_code == 404
    assert api.post("/api/projects/p1/status", {"status": "dead"}).status_code == 422


def test_the_owner_creates_an_epic_a_task_can_hang_from(api: Api, project: str):
    epic = api.post("/api/epics", {"id": "e1", "project_id": "p1", "title": "Stage 1"})
    assert epic.status_code == 200
    assert epic.json() == {"id": "e1", "project_id": "p1", "title": "Stage 1"}
    task = api.post("/api/tasks", task_body(parent_id="e1"))
    assert task.status_code == 200 and task.json()["parent_id"] == "e1"
    missing = api.post("/api/epics", {"id": "e2", "project_id": "nope", "title": "x"})
    assert missing.status_code == 404
    taken = api.post("/api/epics", {"id": "e1", "project_id": "p1", "title": "x"})
    assert taken.status_code == 409


def test_the_owner_registers_and_lists_agents(api: Api, project: str):
    registered = api.post("/api/agents", AGENT)
    assert registered.status_code == 200
    assert registered.json() == AGENT
    assert api.get("/api/agents").json() == [AGENT]


def test_an_agent_profile_has_no_secret_and_takes_no_extra_field(api: Api, project: str):
    api.post("/api/agents", AGENT)
    assert set(api.get("/api/agents").json()[0]) == set(AGENT)
    assert api.post("/api/agents", {**AGENT, "id": "a2", "token": "x"}).status_code == 422


def test_bad_agent_profiles_are_refused(api: Api, project: str):
    api.post("/api/agents", AGENT)
    assert api.post("/api/agents", AGENT).status_code == 409
    assert api.post("/api/agents", {**AGENT, "id": "a2", "queue_limit": 0}).status_code == 422
    assert api.post("/api/agents", {**AGENT, "id": "a3", "kind": "owner"}).status_code == 422
    assert api.post("/api/agents", {**AGENT, "id": "a4", "kind": "robot"}).status_code == 422
    assert api.post("/api/agents", {**AGENT, "id": ""}).status_code == 422


# --- proposals ----------------------------------------------------------------------------


def _propose(api: Api) -> int:
    """The orchestrator session asks to open a project (a use case REST does not expose)."""
    profile = {**AGENT, "id": "o1", "kind": "orchestrator"}
    assert api.post("/api/agents", profile).status_code == 200
    proposed = api.app.state.registry.propose_open_project(
        Actor(ActorKind.ORCHESTRATOR, "o1"),
        Project("p9", "New thing", "Personal"),
        "Opens the new thing.",
        ("README.md",),
    )
    assert isinstance(proposed, Proposed) and proposed.proposal.id is not None
    return proposed.proposal.id


def test_a_pending_proposal_is_listed_with_its_summary_and_files(api: Api, project: str):
    proposal_id = _propose(api)
    listed = api.get("/api/proposals").json()
    assert len(listed) == 1
    assert listed[0]["id"] == proposal_id and listed[0]["project_id"] == "p9"
    assert listed[0]["kind"] == "open_project" and listed[0]["state"] == "pending"
    assert listed[0]["summary"] == "Opens the new thing." and listed[0]["files"] == ["README.md"]


def test_approving_a_proposal_opens_the_project(api: Api, project: str):
    proposal_id = _propose(api)
    response = api.post(f"/api/proposals/{proposal_id}/resolve", {"approve": True})
    assert response.status_code == 200 and response.json()["state"] == "approved"
    assert api.get("/api/proposals").json() == []
    assert "p9" in [p["id"] for p in api.get("/api/projects").json()]


def test_rejecting_a_proposal_needs_a_note_and_opens_nothing(api: Api, project: str):
    proposal_id = _propose(api)
    assert api.post(f"/api/proposals/{proposal_id}/resolve", {"approve": False}).status_code == 422
    rejected = api.post(
        f"/api/proposals/{proposal_id}/resolve", {"approve": False, "note": "Not now."}
    )
    assert rejected.status_code == 200 and rejected.json()["state"] == "rejected"
    assert "p9" not in [p["id"] for p in api.get("/api/projects").json()]


def test_an_unknown_or_resolved_proposal_is_refused(api: Api, project: str):
    assert api.post("/api/proposals/999/resolve", {"approve": True}).status_code == 404
    assert api.post("/api/proposals/abc/resolve", {"approve": True}).status_code == 422
    proposal_id = _propose(api)
    api.post(f"/api/proposals/{proposal_id}/resolve", {"approve": True})
    again = api.post(f"/api/proposals/{proposal_id}/resolve", {"approve": True})
    assert again.status_code == 409 and again.json()["code"] == "request_not_pending"


@pytest.mark.parametrize(
    "proposal_id",
    ["99999999999999999999999", "9223372036854775808", "-9223372036854775809", "0", "-1"],
)
def test_a_proposal_id_outside_what_the_database_can_hold_is_a_422_not_a_500(
    api: Api, proposal_id: str
):
    response = api.post(f"/api/proposals/{proposal_id}/resolve", {"approve": True})
    assert response.status_code == 422


def test_the_largest_possible_proposal_id_is_simply_unknown(api: Api):
    response = api.post(f"/api/proposals/{2**63 - 1}/resolve", {"approve": True})
    assert response.status_code == 404


def test_the_epics_are_listed_in_creation_order_and_by_project(api: Api, project: str):
    api.post("/api/projects", {"id": "p2", "title": "Other", "area": "Personal"})
    for epic, owner, title in (("z", "p1", "Last letter"), ("a", "p2", "Other"), ("m", "p1", "M")):
        assert api.post("/api/epics", {"id": epic, "project_id": owner, "title": title}).is_success
    assert api.get("/api/epics").json() == [
        {"id": "z", "project_id": "p1", "title": "Last letter"},
        {"id": "a", "project_id": "p2", "title": "Other"},
        {"id": "m", "project_id": "p1", "title": "M"},
    ]
    assert [e["id"] for e in api.get("/api/epics", project_id="p1").json()] == ["z", "m"]
    assert api.get("/api/epics", project_id="nope").json() == []


def test_the_epics_are_private(app: FastAPI):
    with TestClient(app, base_url=ORIGIN) as anonymous:
        assert anonymous.get("/api/epics").status_code == 401


def test_an_agent_sees_only_the_epics_of_its_projects(api: Api, project: str):
    api.post("/api/projects", {"id": "p2", "title": "Other", "area": "Personal"})
    api.post("/api/epics", {"id": "mine", "project_id": "p1", "title": "Mine"})
    api.post("/api/epics", {"id": "theirs", "project_id": "p2", "title": "Theirs"})
    assert api.post("/api/agents", AGENT).is_success
    queries = api.app.state.registry_queries
    assert [e.id for e in queries.list_epics(Actor(ActorKind.AGENT, "a1"))] == ["mine"]
    assert queries.list_epics(Actor(ActorKind.AGENT, "nobody")) == []


@pytest.mark.parametrize("agent_id", ["owner", "system"])
def test_a_reserved_agent_id_is_refused_and_nothing_is_registered(
    api: Api, project: str, agent_id: str
):
    refused = api.post("/api/agents", {**AGENT, "id": agent_id})
    assert refused.status_code == 422
    assert refused.json()["code"] == "field_not_allowed"
    assert api.get("/api/agents").json() == []
