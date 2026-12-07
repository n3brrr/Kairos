"""Access requests: an agent asks for a profile or for more, and only the owner grants it.

Pure rules over values (slice 6 design §1, ADR-0009). An enrolment comes from a caller nobody has
identified, so it grants nothing, is limited in number, expires, and is recorded as the system's
and not as the agent's. The secret never reaches this module: only its hash does, and no event
holds it.
"""

from dataclasses import dataclass, field, replace
from datetime import datetime, timedelta
from enum import StrEnum

from kairos.domain.actor import Actor, ActorKind, AgentProfile, effective_kind
from kairos.domain.decision import Rejected, RejectionCode
from kairos.domain.events import Event, EventType
from kairos.domain.model import is_blank

PENDING_LIMIT = 5
"""Enrolments that may wait at once."""
EXPIRES_AFTER = timedelta(hours=1)
"""How long an enrolment waits. A widening comes from an identified agent and does not expire."""
RESERVED_IDS = frozenset({"owner", "system"})
_PROFILE_KINDS = frozenset({ActorKind.AGENT, ActorKind.ORCHESTRATOR})
_NOBODY_YET = Actor(ActorKind.SYSTEM, "system")


class AccessKind(StrEnum):
    ENROL = "enrol"
    WIDEN = "widen"


class AccessState(StrEnum):
    PENDING = "pending"
    APPROVED = "approved"
    REJECTED = "rejected"
    EXPIRED = "expired"


@dataclass(frozen=True)
class AccessRequest:
    """What is asked for. `token_hash` is set on an enrolment only."""

    id: str
    kind: AccessKind
    agent_id: str
    agent_kind: ActorKind
    task_types: frozenset[str]
    project_ids: frozenset[str]
    requested_at: datetime
    token_hash: str | None = field(default=None, repr=False)
    state: AccessState = AccessState.PENDING
    note: str | None = None


@dataclass(frozen=True)
class AccessResolved:
    """The decided request, the profile to save (`None` when rejected) and the events."""

    request: AccessRequest
    profile: AgentProfile | None
    events: tuple[Event, ...]


def access_code(token_hash: str) -> str:
    """The short code the terminal and the app both show, to match a card to its request."""
    return token_hash[:6].upper()


def is_expired(request: AccessRequest, now: datetime) -> bool:
    return request.kind is AccessKind.ENROL and now - request.requested_at >= EXPIRES_AFTER


def _requested(actor: Actor, request: AccessRequest) -> Event:
    payload: dict[str, object] = {
        "kind": request.kind.value,
        "agent_id": request.agent_id,
        "agent_kind": request.agent_kind.value,
        "task_types": sorted(request.task_types),
        "project_ids": sorted(request.project_ids),
    }
    return Event(EventType.ACCESS_REQUESTED, request.id, actor, payload)


def _duplicate() -> Rejected:
    return Rejected(RejectionCode.DUPLICATE_REQUEST, "A request for that agent is already waiting.")


def decide_request_enrolment(
    request: AccessRequest, id_taken: bool, pending_for_id: bool, pending_count: int
) -> Event | Rejected:
    """Record a request for a new profile from a caller that has no identity yet."""
    if request.agent_id in RESERVED_IDS:
        return Rejected(RejectionCode.FIELD_NOT_ALLOWED, "That agent id is reserved.")
    if request.agent_kind not in _PROFILE_KINDS or request.token_hash is None:
        return Rejected(
            RejectionCode.FIELD_NOT_ALLOWED,
            "A request is for an agent or the orchestrator, with the hash of its secret.",
        )
    if id_taken:
        return Rejected(RejectionCode.ALREADY_EXISTS, "That agent already exists.")
    if pending_for_id:
        return _duplicate()
    if pending_count >= PENDING_LIMIT:
        return Rejected(
            RejectionCode.TOO_MANY_PENDING, "Too many requests are waiting for the owner."
        )
    return _requested(_NOBODY_YET, request)


def decide_request_widen(
    actor: Actor, profile: AgentProfile | None, request: AccessRequest, pending_for_id: bool
) -> Event | Rejected:
    """An identified agent asks for more projects or task types, for itself."""
    if (
        actor.via is not None
        or effective_kind(actor) not in _PROFILE_KINDS
        or profile is None
        or profile.id != actor.id
        or request.agent_id != actor.id
    ):
        return Rejected(RejectionCode.NOT_PERMITTED, "Only an agent asks, and only for itself.")
    if (
        request.task_types <= profile.allowed_task_types
        and request.project_ids <= profile.allowed_project_ids
    ):
        return Rejected(RejectionCode.FIELD_NOT_ALLOWED, "You already hold all of that.")
    if pending_for_id:
        return _duplicate()
    return _requested(actor, request)


def decide_resolve_access(
    actor: Actor,
    request: AccessRequest | None,
    approve: bool,
    note: str | None,
    profile: AgentProfile | None,
    known_projects: frozenset[str],
    known_types: frozenset[str],
    now: datetime,
) -> AccessResolved | Rejected:
    """The owner approves or rejects. `profile` is the stored one with the request's agent id."""
    if effective_kind(actor) is not ActorKind.OWNER:
        return Rejected(RejectionCode.NOT_PERMITTED, "Only the owner decides this.")
    if request is None:
        return Rejected(RejectionCode.NOT_FOUND, "No such request.")
    if request.state is not AccessState.PENDING or is_expired(request, now):
        return Rejected(RejectionCode.REQUEST_NOT_PENDING, "The request is no longer waiting.")
    if not approve and is_blank(note):
        return Rejected(RejectionCode.REASON_REQUIRED, "Rejecting a request needs a note.")
    resolved = Event(
        EventType.ACCESS_RESOLVED,
        request.id,
        actor,
        {"kind": request.kind.value, "agent_id": request.agent_id, "approved": approve},
        reason=note,
    )
    if not approve:
        rejected = replace(request, state=AccessState.REJECTED, note=note)
        return AccessResolved(rejected, None, (resolved,))
    if unknown := sorted(request.project_ids - known_projects):
        return Rejected(RejectionCode.NOT_FOUND, f"No project {', '.join(unknown)}.")
    if unknown := sorted(request.task_types - known_types):
        return Rejected(RejectionCode.NOT_FOUND, f"No task type {', '.join(unknown)}.")
    approved = replace(request, state=AccessState.APPROVED, note=note)
    if request.kind is AccessKind.ENROL:
        if profile is not None:
            return Rejected(RejectionCode.ALREADY_EXISTS, "That agent already exists.")
        new = AgentProfile(
            request.agent_id, request.agent_kind, request.task_types, request.project_ids
        )
        registered = Event(
            EventType.AGENT_REGISTERED,
            new.id,
            actor,
            {"kind": new.kind.value, "queue_limit": new.queue_limit},
        )
        return AccessResolved(approved, new, (registered, resolved))
    if profile is None:
        return Rejected(RejectionCode.NOT_FOUND, "No such agent.")
    wider = replace(
        profile,
        allowed_task_types=profile.allowed_task_types | request.task_types,
        allowed_project_ids=profile.allowed_project_ids | request.project_ids,
    )
    widened = Event(
        EventType.AGENT_SCOPE_WIDENED,
        profile.id,
        actor,
        {
            "project_ids": sorted(request.project_ids - profile.allowed_project_ids),
            "task_types": sorted(request.task_types - profile.allowed_task_types),
        },
    )
    return AccessResolved(approved, wider, (widened, resolved))
