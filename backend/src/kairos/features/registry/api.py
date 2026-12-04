"""Projects, epics, agent profiles and project proposals, as the owner."""

from datetime import datetime
from typing import Annotated

from fastapi import APIRouter, Path, Request
from pydantic import BaseModel, Field

from kairos.adapters.http.edges import CleanText, Identifier, Strict
from kairos.adapters.http.errors import PROBLEM_RESPONSES, or_refuse
from kairos.domain.actor import ActorKind, AgentProfile
from kairos.domain.proposals import ProjectProposal, ProposalKind, ProposalState
from kairos.domain.registry import Epic, Project
from kairos.domain.status import ProjectStatus
from kairos.features.auth.guard import OwnerActor
from kairos.features.registry.queries import RegistryQueries
from kairos.features.registry.service import RegistryService

router = APIRouter(prefix="/api", tags=["registry"], responses=PROBLEM_RESPONSES)

MAX_SQLITE_INTEGER = 2**63 - 1
MAX_QUEUE_LIMIT = 1000
"""An upper bound for the edge: a number SQLite cannot store must be a 422, never a 500."""


class ProjectResponse(BaseModel):
    id: str
    title: str
    area: str
    status: ProjectStatus


def project_response(project: Project) -> ProjectResponse:
    return ProjectResponse(
        id=project.id, title=project.title, area=project.area, status=project.status
    )


class CreateProjectRequest(Strict):
    id: Identifier
    title: CleanText
    area: CleanText


class ProjectStatusRequest(Strict):
    status: ProjectStatus


class EpicResponse(BaseModel):
    id: str
    project_id: str
    title: str


def epic_response(epic: Epic) -> EpicResponse:
    return EpicResponse(id=epic.id, project_id=epic.project_id, title=epic.title)


class CreateEpicRequest(Strict):
    id: Identifier
    project_id: Identifier
    title: CleanText


class AgentResponse(BaseModel):
    """A profile: what an agent may work on. It holds no token or any other secret."""

    id: str
    kind: ActorKind
    allowed_task_types: list[str]
    allowed_project_ids: list[str]
    queue_limit: int


def agent_response(profile: AgentProfile) -> AgentResponse:
    return AgentResponse(
        id=profile.id,
        kind=profile.kind,
        allowed_task_types=sorted(profile.allowed_task_types),
        allowed_project_ids=sorted(profile.allowed_project_ids),
        queue_limit=profile.queue_limit,
    )


class RegisterAgentRequest(Strict):
    id: Identifier
    kind: ActorKind
    allowed_task_types: list[Identifier]
    allowed_project_ids: list[Identifier]
    queue_limit: int = Field(le=MAX_QUEUE_LIMIT)


class ProposalResponse(BaseModel):
    id: int
    project_id: str
    kind: ProposalKind
    requested_by: str
    via: str | None
    summary: str
    files: list[str]
    title: str | None
    area: str | None
    target_status: ProjectStatus | None
    state: ProposalState
    note: str | None
    requested_at: datetime | None = None
    """When it was proposed. Only the owner's list fills it."""


def proposal_response(
    proposal: ProjectProposal, requested_at: datetime | None = None
) -> ProposalResponse:
    assert proposal.id is not None  # a stored proposal always has one
    return ProposalResponse(
        id=proposal.id,
        project_id=proposal.project_id,
        kind=proposal.kind,
        requested_by=proposal.requested_by,
        via=proposal.via,
        summary=proposal.summary,
        files=list(proposal.files),
        title=proposal.title,
        area=proposal.area,
        target_status=proposal.target_status,
        state=proposal.state,
        note=proposal.note,
        requested_at=requested_at,
    )


class ResolveProposalRequest(Strict):
    approve: bool
    note: CleanText | None = None


@router.get("/projects", operation_id="list_projects")
def list_projects(request: Request, actor: OwnerActor) -> list[ProjectResponse]:
    queries: RegistryQueries = request.app.state.registry_queries
    return [project_response(p) for p in queries.list_projects(actor)]


@router.post("/projects", operation_id="create_project")
def create_project(
    body: CreateProjectRequest, request: Request, actor: OwnerActor
) -> ProjectResponse:
    service: RegistryService = request.app.state.registry
    project = Project(body.id, body.title, body.area)
    return project_response(or_refuse(service.create_project(actor, project)).item)


@router.post("/projects/{project_id}/status", operation_id="change_project_status")
def change_project_status(
    project_id: str,
    body: ProjectStatusRequest,
    request: Request,
    actor: OwnerActor,
) -> ProjectResponse:
    service: RegistryService = request.app.state.registry
    decision = service.change_project_status(actor, project_id, body.status)
    return project_response(or_refuse(decision).item)


@router.get("/epics", operation_id="list_epics")
def list_epics(
    request: Request, actor: OwnerActor, project_id: str | None = None
) -> list[EpicResponse]:
    queries: RegistryQueries = request.app.state.registry_queries
    return [epic_response(e) for e in queries.list_epics(actor, project_id)]


@router.post("/epics", operation_id="create_epic")
def create_epic(body: CreateEpicRequest, request: Request, actor: OwnerActor) -> EpicResponse:
    service: RegistryService = request.app.state.registry
    epic = or_refuse(service.create_epic(actor, Epic(body.id, body.project_id, body.title))).item
    return epic_response(epic)


@router.get("/agents", operation_id="list_agents")
def list_agents(request: Request, actor: OwnerActor) -> list[AgentResponse]:
    queries: RegistryQueries = request.app.state.registry_queries
    return [agent_response(a) for a in queries.list_agents(actor)]


@router.post("/agents", operation_id="register_agent")
def register_agent(
    body: RegisterAgentRequest, request: Request, actor: OwnerActor
) -> AgentResponse:
    service: RegistryService = request.app.state.registry
    profile = AgentProfile(
        id=body.id,
        kind=body.kind,
        allowed_task_types=frozenset(body.allowed_task_types),
        allowed_project_ids=frozenset(body.allowed_project_ids),
        queue_limit=body.queue_limit,
    )
    return agent_response(or_refuse(service.register_agent(actor, profile)).item)


@router.get("/proposals", operation_id="list_proposals")
def list_proposals(request: Request, actor: OwnerActor) -> list[ProposalResponse]:
    service: RegistryService = request.app.state.registry
    queries: RegistryQueries = request.app.state.registry_queries
    pending = service.pending_project_proposals(actor)
    asked = queries.proposal_times(actor, [p.project_id for p in pending])
    return [proposal_response(p, asked.get(p.project_id)) for p in pending]


@router.post("/proposals/{proposal_id}/resolve", operation_id="resolve_proposal")
def resolve_proposal(
    proposal_id: Annotated[int, Path(ge=1, le=MAX_SQLITE_INTEGER)],
    body: ResolveProposalRequest,
    request: Request,
    actor: OwnerActor,
) -> ProposalResponse:
    service: RegistryService = request.app.state.registry
    decision = service.resolve_project_proposal(actor, proposal_id, body.approve, body.note)
    return proposal_response(or_refuse(decision).proposal)
