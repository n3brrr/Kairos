"""Access requests: who may ask, who decides and what approving grants (slice 6 design §1)."""

from dataclasses import replace
from datetime import UTC, datetime, timedelta
from typing import Any

import pytest

from kairos.domain.access import (
    PENDING_LIMIT,
    AccessKind,
    AccessRequest,
    AccessResolved,
    AccessState,
    access_code,
    decide_request_enrolment,
    decide_request_widen,
    decide_resolve_access,
    is_expired,
)
from kairos.domain.actor import Actor, ActorKind, AgentProfile
from kairos.domain.decision import Rejected, RejectionCode
from kairos.domain.events import Event, EventType

NOW = datetime(2026, 12, 7, 12, 0, tzinfo=UTC)
OWNER = Actor(ActorKind.OWNER, "owner")
HASH = "ab12cd" + "0" * 58
PROJECTS = frozenset({"p1", "p2"})
TYPES = frozenset({"bug", "chore", "feature"})

ENROL = AccessRequest(
    id="acc_0123456789abcdef",
    kind=AccessKind.ENROL,
    agent_id="builder",
    agent_kind=ActorKind.AGENT,
    task_types=frozenset({"bug"}),
    project_ids=frozenset({"p1"}),
    requested_at=NOW,
    token_hash=HASH,
)
PROFILE = AgentProfile("a1", ActorKind.AGENT, frozenset({"bug"}), frozenset({"p1"}), queue_limit=2)
WIDEN = replace(
    ENROL,
    kind=AccessKind.WIDEN,
    agent_id="a1",
    task_types=frozenset({"chore"}),
    project_ids=frozenset({"p1", "p2"}),
    token_hash=None,
)


def _code(decision: Any) -> RejectionCode:
    assert isinstance(decision, Rejected), decision
    return decision.code


def enrol(
    request: AccessRequest = ENROL,
    *,
    id_taken: bool = False,
    pending_for_id: bool = False,
    pending_count: int = 0,
):
    return decide_request_enrolment(request, id_taken, pending_for_id, pending_count)


def resolve(
    request: AccessRequest | None = ENROL,
    *,
    actor: Actor = OWNER,
    approve: bool = True,
    note: str | None = None,
    profile: AgentProfile | None = None,
    now: datetime = NOW,
):
    return decide_resolve_access(actor, request, approve, note, profile, PROJECTS, TYPES, now)


# --- asking for a profile --------------------------------------------------------------------


def test_an_enrolment_is_recorded_without_the_hash_and_not_as_the_agent():
    event = enrol()
    assert isinstance(event, Event)
    assert event.type is EventType.ACCESS_REQUESTED
    assert event.entity_id == ENROL.id
    # Nobody has proved who is asking yet, so the history does not say the agent did.
    assert event.actor == Actor(ActorKind.SYSTEM, "system")
    assert event.payload == {
        "kind": "enrol",
        "agent_id": "builder",
        "agent_kind": "agent",
        "task_types": ["bug"],
        "project_ids": ["p1"],
    }
    assert HASH not in repr(event) and HASH not in repr(ENROL)


@pytest.mark.parametrize(
    ("change", "facts", "code"),
    [
        ({"agent_id": "owner"}, {}, RejectionCode.FIELD_NOT_ALLOWED),
        ({"agent_id": "system"}, {}, RejectionCode.FIELD_NOT_ALLOWED),
        ({"agent_kind": ActorKind.OWNER}, {}, RejectionCode.FIELD_NOT_ALLOWED),
        ({"agent_kind": ActorKind.SYSTEM}, {}, RejectionCode.FIELD_NOT_ALLOWED),
        ({"token_hash": None}, {}, RejectionCode.FIELD_NOT_ALLOWED),
        ({}, {"id_taken": True}, RejectionCode.ALREADY_EXISTS),
        ({}, {"pending_for_id": True}, RejectionCode.DUPLICATE_REQUEST),
        ({}, {"pending_count": PENDING_LIMIT}, RejectionCode.TOO_MANY_PENDING),
    ],
)
def test_an_enrolment_is_refused(change: dict[str, Any], facts: dict[str, Any], code: Any):
    assert _code(enrol(replace(ENROL, **change), **facts)) is code


def test_the_code_is_the_start_of_the_hash():
    assert access_code(HASH) == "AB12CD"


def test_only_an_enrolment_expires_and_after_an_hour():
    later = NOW + timedelta(hours=1)
    assert not is_expired(ENROL, later - timedelta(seconds=1))
    assert is_expired(ENROL, later)
    assert not is_expired(WIDEN, later + timedelta(days=30))


# --- asking for more -------------------------------------------------------------------------


def test_an_agent_asks_for_more_for_itself():
    actor = Actor(ActorKind.AGENT, "a1")
    event = decide_request_widen(actor, PROFILE, WIDEN, False)
    assert isinstance(event, Event)
    assert event.type is EventType.ACCESS_REQUESTED and event.actor == actor


@pytest.mark.parametrize(
    ("actor", "profile", "request_", "pending", "code"),
    [
        (
            Actor(ActorKind.AGENT, "a1", via="sub"),
            PROFILE,
            WIDEN,
            False,
            RejectionCode.NOT_PERMITTED,
        ),
        (
            Actor(ActorKind.ORCHESTRATOR, "a1", via="sub"),
            PROFILE,
            WIDEN,
            False,
            RejectionCode.NOT_PERMITTED,
        ),
        (OWNER, PROFILE, WIDEN, False, RejectionCode.NOT_PERMITTED),
        (Actor(ActorKind.AGENT, "a1"), None, WIDEN, False, RejectionCode.NOT_PERMITTED),
        (Actor(ActorKind.AGENT, "a2"), PROFILE, WIDEN, False, RejectionCode.NOT_PERMITTED),
        (
            Actor(ActorKind.AGENT, "a1"),
            PROFILE,
            replace(WIDEN, task_types=frozenset({"bug"}), project_ids=frozenset({"p1"})),
            False,
            RejectionCode.FIELD_NOT_ALLOWED,
        ),
        (Actor(ActorKind.AGENT, "a1"), PROFILE, WIDEN, True, RejectionCode.DUPLICATE_REQUEST),
    ],
)
def test_asking_for_more_is_refused(
    actor: Actor,
    profile: AgentProfile | None,
    request_: AccessRequest,
    pending: bool,
    code: RejectionCode,
):
    assert _code(decide_request_widen(actor, profile, request_, pending)) is code


# --- deciding --------------------------------------------------------------------------------


@pytest.mark.parametrize(
    "actor",
    [
        Actor(ActorKind.AGENT, "a1"),
        Actor(ActorKind.ORCHESTRATOR, "o1"),
        Actor(ActorKind.SYSTEM, "system"),
    ],
)
def test_only_the_owner_decides_and_learns_nothing_otherwise(actor: Actor):
    assert _code(resolve(actor=actor)) is RejectionCode.NOT_PERMITTED
    assert _code(resolve(None, actor=actor)) is RejectionCode.NOT_PERMITTED


@pytest.mark.parametrize(
    ("kwargs", "code"),
    [
        ({"request": None}, RejectionCode.NOT_FOUND),
        (
            {"request": replace(ENROL, state=AccessState.APPROVED)},
            RejectionCode.REQUEST_NOT_PENDING,
        ),
        (
            {"request": replace(ENROL, state=AccessState.EXPIRED)},
            RejectionCode.REQUEST_NOT_PENDING,
        ),
        ({"now": NOW + timedelta(hours=1)}, RejectionCode.REQUEST_NOT_PENDING),
        ({"approve": False, "note": " "}, RejectionCode.REASON_REQUIRED),
        ({"request": replace(ENROL, project_ids=frozenset({"nope"}))}, RejectionCode.NOT_FOUND),
        ({"request": replace(ENROL, task_types=frozenset({"nope"}))}, RejectionCode.NOT_FOUND),
        ({"profile": replace(PROFILE, id="builder")}, RejectionCode.ALREADY_EXISTS),
        ({"request": WIDEN, "profile": None}, RejectionCode.NOT_FOUND),
    ],
)
def test_a_decision_is_refused(kwargs: dict[str, Any], code: RejectionCode):
    assert _code(resolve(**kwargs)) is code


def test_an_unknown_project_is_named():
    decision = resolve(replace(ENROL, project_ids=frozenset({"nope"})))
    assert isinstance(decision, Rejected) and "nope" in decision.message


def test_approving_an_enrolment_registers_the_profile_asked_for():
    decision = resolve(note="Welcome")
    assert isinstance(decision, AccessResolved)
    assert decision.request.state is AccessState.APPROVED
    assert decision.profile == AgentProfile(
        "builder", ActorKind.AGENT, frozenset({"bug"}), frozenset({"p1"}), 3
    )
    registered, resolved = decision.events
    assert registered.type is EventType.AGENT_REGISTERED
    assert registered.entity_id == "builder" and registered.actor == OWNER
    assert registered.payload == {"kind": "agent", "queue_limit": 3}
    assert resolved.type is EventType.ACCESS_RESOLVED and resolved.reason == "Welcome"
    assert resolved.payload == {"kind": "enrol", "agent_id": "builder", "approved": True}


def test_approving_more_adds_it_and_keeps_the_queue():
    decision = resolve(WIDEN, profile=PROFILE)
    assert isinstance(decision, AccessResolved)
    assert decision.profile == AgentProfile(
        "a1", ActorKind.AGENT, frozenset({"bug", "chore"}), frozenset({"p1", "p2"}), 2
    )
    widened, resolved = decision.events
    assert widened.type is EventType.AGENT_SCOPE_WIDENED
    assert widened.payload == {"project_ids": ["p2"], "task_types": ["chore"]}
    assert resolved.type is EventType.ACCESS_RESOLVED


def test_rejecting_grants_nothing():
    decision = resolve(approve=False, note="Who is this?")
    assert isinstance(decision, AccessResolved)
    assert decision.profile is None and decision.request.state is AccessState.REJECTED
    (event,) = decision.events
    assert event.type is EventType.ACCESS_RESOLVED and event.payload["approved"] is False
