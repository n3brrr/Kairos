"""`/api/access-requests`: an agent asks without logging in; the owner reads and decides.

Asking is the one write on the `/api` allow-list (`guard.ENROL_ROUTE`): it only creates a pending
request, and a browser cannot make it (ADR-0009). No response ever holds the hash.
"""

from datetime import datetime
from typing import Annotated, Literal

from fastapi import APIRouter, Request
from pydantic import BaseModel, Field

from kairos.adapters.http.edges import Identifier, Strict
from kairos.adapters.http.errors import PROBLEM_RESPONSES, or_refuse
from kairos.domain.access import AccessKind, AccessRequest, AccessState, access_code
from kairos.domain.actor import ActorKind
from kairos.features.access.service import AccessService
from kairos.features.approvals.api import ResolveRequest
from kairos.features.auth.guard import OwnerActor

router = APIRouter(prefix="/api/access-requests", tags=["access"], responses=PROBLEM_RESPONSES)

MAX_ASKED = 20
"""Task types or projects in one request."""
Asked = Annotated[list[Identifier], Field(max_length=MAX_ASKED)]


class EnrolRequest(Strict):
    agent_id: Identifier
    kind: Literal["agent", "orchestrator"]
    task_types: Asked
    project_ids: Asked
    token_hash: Annotated[str, Field(pattern=r"^[0-9a-f]{64}$")]
    """SHA-256 of a secret the caller generated and keeps."""


class EnrolledResponse(BaseModel):
    id: str
    code: str
    """Shown in the terminal and on the owner's card, to match the two."""


class AccessRequestResponse(BaseModel):
    id: str
    kind: AccessKind
    agent_id: str
    agent_kind: ActorKind
    task_types: list[str]
    project_ids: list[str]
    requested_at: datetime
    state: AccessState
    note: str | None
    code: str | None
    """Set for a new agent only."""


def access_response(request: AccessRequest) -> AccessRequestResponse:
    return AccessRequestResponse(
        id=request.id,
        kind=request.kind,
        agent_id=request.agent_id,
        agent_kind=request.agent_kind,
        task_types=sorted(request.task_types),
        project_ids=sorted(request.project_ids),
        requested_at=request.requested_at,
        state=request.state,
        note=request.note,
        code=access_code(request.token_hash) if request.token_hash is not None else None,
    )


@router.post("", operation_id="request_enrolment")
def request_enrolment(body: EnrolRequest, request: Request) -> EnrolledResponse:
    service: AccessService = request.app.state.access
    made = or_refuse(
        service.request_enrolment(
            body.agent_id,
            ActorKind(body.kind),
            frozenset(body.task_types),
            frozenset(body.project_ids),
            body.token_hash,
        )
    )
    return EnrolledResponse(id=made.id, code=access_code(body.token_hash))


@router.get("", operation_id="list_access_requests")
def list_access_requests(request: Request, actor: OwnerActor) -> list[AccessRequestResponse]:
    service: AccessService = request.app.state.access
    return [access_response(r) for r in or_refuse(service.pending(actor))]


@router.post("/{request_id}/resolve", operation_id="resolve_access_request")
def resolve_access_request(
    request_id: str, body: ResolveRequest, request: Request, actor: OwnerActor
) -> AccessRequestResponse:
    service: AccessService = request.app.state.access
    return access_response(or_refuse(service.resolve(actor, request_id, body.approve, body.note)))
