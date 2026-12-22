from collections.abc import Callable
from dataclasses import replace
from typing import Any

import pytest

from kairos.domain.actor import Actor, ActorKind, AgentProfile
from kairos.domain.decision import Rejected, RejectionCode
from kairos.domain.events import EventType
from kairos.domain.registry import (
    Created,
    Epic,
    Project,
    RegistryDecision,
    decide_create_epic,
    decide_create_project,
    decide_register_agent,
)
from kairos.domain.status import ProjectStatus

ACTORS = {
    ActorKind.OWNER: Actor(ActorKind.OWNER, "owner"),
    ActorKind.ORCHESTRATOR: Actor(ActorKind.ORCHESTRATOR, "o1"),
    ActorKind.AGENT: Actor(ActorKind.AGENT, "a1"),
    ActorKind.SYSTEM: Actor(ActorKind.SYSTEM, "sys"),
}
OWNER = ACTORS[ActorKind.OWNER]
PROJECT = Project("p1", "Kairos", "Development")
EPIC = Epic("e1", "p1", "Persistence")
PROFILE = AgentProfile("a1", ActorKind.AGENT, frozenset({"bug"}), frozenset({"p1"}))

SUBAGENT = Actor(ActorKind.ORCHESTRATOR, "o1", via="sub")

Decide = Callable[[Actor], RegistryDecision[Any]]
OWNER_ONLY: dict[str, Decide] = {
    "project": lambda actor: decide_create_project(actor, PROJECT),
}


@pytest.mark.parametrize("operation", list(OWNER_ONLY))
@pytest.mark.parametrize("kind", list(ACTORS))
def test_only_the_owner_creates_a_project_directly(kind: ActorKind, operation: str):
    decision = OWNER_ONLY[operation](ACTORS[kind])
    if kind is ActorKind.OWNER:
        assert isinstance(decision, Created)
        assert len(decision.events) == 1
        assert decision.events[0].actor == OWNER
    else:
        assert isinstance(decision, Rejected)
        assert decision.code is RejectionCode.NOT_PERMITTED


@pytest.mark.parametrize(
    ("actor", "allowed"),
    [
        (OWNER, True),
        (ACTORS[ActorKind.ORCHESTRATOR], True),
        (SUBAGENT, False),
        (ACTORS[ActorKind.AGENT], False),
        (ACTORS[ActorKind.SYSTEM], False),
    ],
)
def test_the_owner_and_the_plain_orchestrator_create_epics(actor: Actor, allowed: bool):
    decision = decide_create_epic(actor, EPIC, True, registrar=ORCH_PROFILE)
    if allowed:
        assert isinstance(decision, Created)
        assert decision.events[0].actor == actor
    else:
        assert isinstance(decision, Rejected)
        assert decision.code is RejectionCode.NOT_PERMITTED


# --- registering agent profiles --------------------------------------------------------------

ORCH_PROFILE = AgentProfile(
    "o1", ActorKind.ORCHESTRATOR, frozenset({"bug", "chore"}), frozenset({"p1", "p2"})
)
AGENT_PROFILE = AgentProfile("a1", ActorKind.AGENT, frozenset({"bug"}), frozenset({"p1"}))
OWN_ACTOR = ACTORS[ActorKind.ORCHESTRATOR]


@pytest.mark.parametrize(
    ("actor", "registrar"),
    [
        (ACTORS[ActorKind.ORCHESTRATOR], None),
        (SUBAGENT, ORCH_PROFILE),
        (ACTORS[ActorKind.AGENT], AGENT_PROFILE),
        (ACTORS[ActorKind.AGENT], ORCH_PROFILE),
        (ACTORS[ActorKind.SYSTEM], ORCH_PROFILE),
        (ACTORS[ActorKind.ORCHESTRATOR], AGENT_PROFILE),
    ],
)
def test_nobody_else_registers_a_profile(actor: Actor, registrar: AgentProfile | None):
    decision = decide_register_agent(actor, PROFILE, registrar)
    assert _code(decision) is RejectionCode.NOT_PERMITTED


def test_the_owner_registers_any_profile_without_a_registrar():
    assert isinstance(decide_register_agent(OWNER, PROFILE), Created)
    assert isinstance(decide_register_agent(OWNER, ORCH_PROFILE), Created)


def test_an_orchestrator_registers_an_agent_inside_its_scope():
    decision = decide_register_agent(OWN_ACTOR, AGENT_PROFILE, ORCH_PROFILE)
    assert isinstance(decision, Created)
    assert decision.item == AGENT_PROFILE
    (event,) = decision.events
    assert event.actor == OWN_ACTOR
    assert event.payload == {"kind": "agent", "queue_limit": 3, "registered_by_scope": True}


@pytest.mark.parametrize(
    "profile",
    [
        AgentProfile("a1", ActorKind.AGENT, frozenset({"bug"}), frozenset({"p1", "p3"})),
        AgentProfile("a1", ActorKind.AGENT, frozenset({"bug", "feature"}), frozenset({"p1"})),
    ],
)
def test_an_orchestrator_cannot_grant_what_it_does_not_hold(profile: AgentProfile):
    decision = decide_register_agent(OWN_ACTOR, profile, ORCH_PROFILE)
    assert _code(decision) is RejectionCode.OUT_OF_SCOPE


def test_an_orchestrator_cannot_register_an_orchestrator_profile():
    other = AgentProfile("o2", ActorKind.ORCHESTRATOR, frozenset({"bug"}), frozenset({"p1"}))
    assert _code(decide_register_agent(OWN_ACTOR, other, ORCH_PROFILE)) is (
        RejectionCode.FIELD_NOT_ALLOWED
    )


def test_an_orchestrator_registration_still_checks_the_profile_itself():
    blank = AgentProfile(" ", ActorKind.AGENT, frozenset({"bug"}), frozenset({"p1"}))
    assert _code(decide_register_agent(OWN_ACTOR, blank, ORCH_PROFILE)) is RejectionCode.EMPTY_TEXT
    zero = AgentProfile("a1", ActorKind.AGENT, frozenset({"bug"}), frozenset({"p1"}), queue_limit=0)
    assert _code(decide_register_agent(OWN_ACTOR, zero, ORCH_PROFILE)) is (
        RejectionCode.FIELD_NOT_ALLOWED
    )


def test_project_starts_active_and_records_item_created():
    created = decide_create_project(OWNER, PROJECT)
    assert isinstance(created, Created)
    assert created.item.status is ProjectStatus.ACTIVE
    (event,) = created.events
    assert event.type is EventType.ITEM_CREATED
    assert event.entity_id == "p1"
    assert event.payload == {"kind": "project", "title": "Kairos"}


def test_epic_records_item_created_with_its_project():
    created = decide_create_epic(OWNER, EPIC, True)
    assert isinstance(created, Created)
    (event,) = created.events
    assert event.type is EventType.ITEM_CREATED
    assert event.payload == {"kind": "epic", "title": "Persistence", "project": "p1"}


def test_agent_registration_records_its_kind_and_queue_limit():
    created = decide_register_agent(OWNER, PROFILE)
    assert isinstance(created, Created)
    assert created.item == PROFILE
    (event,) = created.events
    assert event.type is EventType.AGENT_REGISTERED
    assert event.entity_id == "a1"
    assert event.payload == {"kind": "agent", "queue_limit": 3}


def _code(decision: RegistryDecision[Any]) -> RejectionCode:
    assert isinstance(decision, Rejected), decision
    return decision.code


@pytest.mark.parametrize(
    "project",
    [
        Project("p1", "  ", "Development"),
        Project("p1", "Kairos", ""),
        Project(" ", "Kairos", "Development"),
    ],
)
def test_project_needs_id_title_and_area(project: Project):
    assert _code(decide_create_project(OWNER, project)) is RejectionCode.EMPTY_TEXT


@pytest.mark.parametrize("epic", [Epic("e1", "p1", " "), Epic("", "p1", "Title")])
def test_epic_needs_id_and_title(epic: Epic):
    assert _code(decide_create_epic(OWNER, epic, True)) is RejectionCode.EMPTY_TEXT


def test_epic_needs_an_existing_project():
    assert _code(decide_create_epic(OWNER, EPIC, False)) is RejectionCode.NOT_FOUND


def test_an_agent_profile_may_describe_the_orchestrator():
    orchestrator = AgentProfile("o1", ActorKind.ORCHESTRATOR, frozenset(), frozenset())
    assert isinstance(decide_register_agent(OWNER, orchestrator), Created)


@pytest.mark.parametrize("kind", [ActorKind.OWNER, ActorKind.SYSTEM])
def test_a_profile_cannot_be_an_owner_or_the_system(kind: ActorKind):
    profile = AgentProfile("x", kind, frozenset(), frozenset())
    assert _code(decide_register_agent(OWNER, profile)) is RejectionCode.FIELD_NOT_ALLOWED


@pytest.mark.parametrize("limit", [0, -1])
def test_queue_limit_is_at_least_one(limit: int):
    profile = AgentProfile("a1", ActorKind.AGENT, frozenset(), frozenset(), queue_limit=limit)
    assert _code(decide_register_agent(OWNER, profile)) is RejectionCode.FIELD_NOT_ALLOWED


def test_a_profile_needs_an_id():
    profile = AgentProfile(" ", ActorKind.AGENT, frozenset(), frozenset())
    assert _code(decide_register_agent(OWNER, profile)) is RejectionCode.EMPTY_TEXT


# --- a taken id is refused by the domain, not only by the use case ----------------------------


TAKEN: dict[str, Decide] = {
    "project": lambda actor: decide_create_project(actor, PROJECT, id_taken=True),
    "epic": lambda actor: decide_create_epic(actor, EPIC, True, id_taken=True),
    "agent": lambda actor: decide_register_agent(actor, PROFILE, ORCH_PROFILE, id_taken=True),
}


@pytest.mark.parametrize("operation", list(TAKEN))
def test_a_taken_id_is_already_exists_for_whoever_may_register(operation: str):
    assert _code(TAKEN[operation](OWNER)) is RejectionCode.ALREADY_EXISTS


def test_an_orchestrator_with_a_taken_id_is_already_exists_and_a_stranger_learns_nothing():
    in_scope = decide_register_agent(OWN_ACTOR, AGENT_PROFILE, ORCH_PROFILE, id_taken=True)
    assert _code(in_scope) is RejectionCode.ALREADY_EXISTS
    stranger = decide_register_agent(ACTORS[ActorKind.AGENT], PROFILE, None, id_taken=True)
    assert _code(stranger) is RejectionCode.NOT_PERMITTED
    epic = decide_create_epic(ACTORS[ActorKind.AGENT], EPIC, True, id_taken=True)
    assert _code(epic) is RejectionCode.NOT_PERMITTED


def test_the_registrar_must_be_the_actors_own_profile():
    someone_else = AgentProfile("o2", ActorKind.ORCHESTRATOR, frozenset({"bug"}), frozenset({"p1"}))
    decision = decide_register_agent(OWN_ACTOR, AGENT_PROFILE, someone_else)
    assert _code(decision) is RejectionCode.NOT_PERMITTED


# --- the orchestrator's own scope also bounds epics and the queue it hands out -----------------


def test_an_orchestrator_creates_epics_only_in_its_own_projects():
    inside = decide_create_epic(OWN_ACTOR, Epic("e1", "p2", "Goal"), True, registrar=ORCH_PROFILE)
    assert isinstance(inside, Created)
    outside = decide_create_epic(OWN_ACTOR, Epic("e1", "p3", "Goal"), True, registrar=ORCH_PROFILE)
    assert _code(outside) is RejectionCode.OUT_OF_SCOPE


def test_an_epic_outside_the_scope_does_not_reveal_whether_the_project_exists():
    for exists in (True, False):
        decision = decide_create_epic(
            OWN_ACTOR, Epic("e1", "p3", "Goal"), exists, registrar=ORCH_PROFILE
        )
        assert _code(decision) is RejectionCode.OUT_OF_SCOPE


@pytest.mark.parametrize(
    "registrar",
    [
        None,
        AgentProfile("o1", ActorKind.AGENT, frozenset({"bug"}), frozenset({"p1"})),
        AgentProfile("o2", ActorKind.ORCHESTRATOR, frozenset({"bug"}), frozenset({"p1"})),
    ],
    ids=["none", "agent-profile", "other-id"],
)
def test_an_orchestrator_needs_its_own_stored_profile_to_create_an_epic(
    registrar: AgentProfile | None,
):
    decision = decide_create_epic(OWN_ACTOR, EPIC, True, registrar=registrar)
    assert _code(decision) is RejectionCode.NOT_PERMITTED


def test_the_owner_creates_epics_anywhere_without_a_registrar():
    assert isinstance(decide_create_epic(OWNER, Epic("e1", "p9", "Goal"), True), Created)


def test_an_orchestrator_cannot_hand_out_a_longer_queue_than_its_own():
    own = AgentProfile(
        "o1", ActorKind.ORCHESTRATOR, frozenset({"bug"}), frozenset({"p1"}), queue_limit=2
    )
    fits = AgentProfile("a1", ActorKind.AGENT, frozenset({"bug"}), frozenset({"p1"}), queue_limit=2)
    too_long = AgentProfile(
        "a1", ActorKind.AGENT, frozenset({"bug"}), frozenset({"p1"}), queue_limit=3
    )
    assert isinstance(decide_register_agent(OWN_ACTOR, fits, own), Created)
    assert _code(decide_register_agent(OWN_ACTOR, too_long, own)) is RejectionCode.OUT_OF_SCOPE
    assert isinstance(decide_register_agent(OWNER, too_long), Created)  # the owner is not capped


@pytest.mark.parametrize("agent_id", ["owner", "system"])
def test_nobody_registers_a_reserved_id(agent_id: str):
    profile = replace(PROFILE, id=agent_id)
    for actor, registrar in (
        (OWNER, None),
        (
            ACTORS[ActorKind.ORCHESTRATOR],
            AgentProfile("o1", ActorKind.ORCHESTRATOR, frozenset({"bug"}), frozenset({"p1"})),
        ),
    ):
        refusal = decide_register_agent(actor, profile, registrar)
        assert isinstance(refusal, Rejected)
        assert refusal.code is RejectionCode.FIELD_NOT_ALLOWED
        assert refusal.message == "That agent id is reserved."
