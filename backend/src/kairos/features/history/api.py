"""`/api/events` and `/api/history`: what happened lately, and whether the log still holds."""

from datetime import datetime
from typing import Annotated

from fastapi import APIRouter, Query, Request
from pydantic import AwareDatetime, BaseModel

from kairos.adapters.http.errors import PROBLEM_RESPONSES, or_refuse
from kairos.domain.events import EventType
from kairos.features.auth.guard import OwnerActor
from kairos.features.history.log import EventRecord
from kairos.features.history.queries import HistoryQueries

router = APIRouter(prefix="/api/events", tags=["history"], responses=PROBLEM_RESPONSES)
check_router = APIRouter(prefix="/api/history", tags=["history"], responses=PROBLEM_RESPONSES)


class EventResponse(BaseModel):
    """One event of the history, with its own hash (the link to the one before is not shown)."""

    seq: int
    id: str
    at: datetime
    actor_kind: str
    actor_id: str
    via: str | None
    entity_id: str
    type: EventType
    payload: dict[str, object]
    reason: str | None
    hash: str


def event_response(record: EventRecord) -> EventResponse:
    return EventResponse(
        seq=record.seq,
        id=record.id,
        at=record.at,
        actor_kind=record.actor_kind.value,
        actor_id=record.actor_id,
        via=record.via,
        entity_id=record.entity_id,
        type=record.type,
        payload=dict(record.payload),
        reason=record.reason,
        hash=record.hash,
    )


@router.get("", operation_id="list_events")
def list_events(
    request: Request,
    actor: OwnerActor,
    type: EventType | None = None,
    since: AwareDatetime | None = None,
    limit: Annotated[int, Query(ge=1, le=200)] = 100,
) -> list[EventResponse]:
    """Newest first. `since` is inclusive and needs an offset."""
    queries: HistoryQueries = request.app.state.history_queries
    records = queries.recent(actor, type=type, since=since, limit=limit)
    return [event_response(r) for r in records]


class HistoryCheckResponse(BaseModel):
    ok: bool
    checked: int
    broken_at: int | None


@check_router.get("/verify", operation_id="verify_history")
def verify_history(request: Request, actor: OwnerActor) -> HistoryCheckResponse:
    """Walk the whole chain. `broken_at` is the first event that does not fit."""
    queries: HistoryQueries = request.app.state.history_queries
    result = or_refuse(queries.check(actor))
    return HistoryCheckResponse(ok=result.ok, checked=result.checked, broken_at=result.broken_at)
