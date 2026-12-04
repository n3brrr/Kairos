"""`/api/approvals`: the queue of delivery and cancellation requests, and the owner's decision."""

from datetime import datetime

from fastapi import APIRouter, Request
from pydantic import BaseModel

from kairos.adapters.http.edges import CleanText, Strict
from kairos.adapters.http.errors import PROBLEM_RESPONSES, or_refuse
from kairos.domain.model import ApprovalRequest, RequestKind, RequestState
from kairos.features.auth.guard import OwnerActor
from kairos.features.tasks.api import TaskResponse, task_response
from kairos.features.tasks.queries import TaskQueries
from kairos.features.tasks.service import TaskService

router = APIRouter(prefix="/api/approvals", tags=["approvals"], responses=PROBLEM_RESPONSES)


class ApprovalResponse(BaseModel):
    task_id: str
    kind: RequestKind
    requested_by: str
    reason: str
    state: RequestState
    note: str | None
    requested_at: datetime | None = None
    """When it was asked. Only the queue fills it."""


def approval_response(
    request: ApprovalRequest, requested_at: datetime | None = None
) -> ApprovalResponse:
    return ApprovalResponse(
        requested_at=requested_at,
        task_id=request.task_id,
        kind=request.kind,
        requested_by=request.requested_by,
        reason=request.reason,
        state=request.state,
        note=request.note,
    )


class ResolveRequest(Strict):
    approve: bool
    note: CleanText | None = None


class Resolution(BaseModel):
    """The task as it is now and the request that was decided."""

    task: TaskResponse
    request: ApprovalResponse | None


@router.get("", operation_id="list_approvals")
def list_approvals(request: Request, actor: OwnerActor) -> list[ApprovalResponse]:
    queries: TaskQueries = request.app.state.queries
    pending = queries.pending_requests(actor)
    asked = queries.request_times(actor, [r.task_id for r in pending])
    return [approval_response(r, asked.get(r.task_id)) for r in pending]


@router.post("/{task_id}/resolve", operation_id="resolve_approval")
def resolve_approval(
    task_id: str, body: ResolveRequest, request: Request, actor: OwnerActor
) -> Resolution:
    service: TaskService = request.app.state.tasks
    decision = or_refuse(service.resolve_request(actor, task_id, body.approve, body.note))
    resolved = decision.request
    return Resolution(
        task=task_response(decision.task),
        request=approval_response(resolved) if resolved is not None else None,
    )
