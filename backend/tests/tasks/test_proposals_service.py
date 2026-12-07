from collections.abc import Callable
from typing import Any

import pytest

from kairos.domain.actor import Actor, ActorKind, AgentProfile
from kairos.domain.decision import Rejected, RejectionCode
from kairos.domain.events import EventType
from kairos.domain.proposals import ProposalKind, ProposalState, Proposed, Resolved
from kairos.domain.registry import Created, Epic, Project
from kairos.domain.status import ProjectStatus
from kairos.features.registry.repository import RegistryRepository

from .support import Env

OWNER = Actor(ActorKind.OWNER, "owner")
ORCH = Actor(ActorKind.ORCHESTRATOR, "o1")
SUB = Actor(ActorKind.ORCHESTRATOR, "o1", via="sub")
A1 = Actor(ActorKind.AGENT, "a1")
SYSTEM = Actor(ActorKind.SYSTEM, "sys")
FILES = ("docs/plan.md", "backend/app.py")
GARDEN = Project("p9", "Garden", "Personal")


def _code(result: Any) -> RejectionCode:
    assert isinstance(result, Rejected), result
    return result.code


def _project_status(env: Env, project_id: str) -> ProjectStatus | None:
    with env.engine.connect() as conn:
        project = RegistryRepository(conn).get_project(project_id)
    return project.status if project is not None else None


def test_the_orchestrator_proposes_and_the_owner_decides(env: Env):
    opened = env.registry.propose_open_project(ORCH, GARDEN, "A garden", FILES)
    closed = env.registry.propose_project_status(
        ORCH, "p1", ProjectStatus.ARCHIVED, "All done", ("docs/done.md",)
    )
    assert isinstance(opened, Proposed) and isinstance(closed, Proposed)
    assert opened.proposal.id is not None and closed.proposal.id is not None

    assert _project_status(env, "p9") is None  # a proposed project does not exist yet
    pending = env.registry.pending_project_proposals(OWNER)
    assert [(p.project_id, p.kind) for p in pending] == [
        ("p9", ProposalKind.OPEN_PROJECT),
        ("p1", ProposalKind.CHANGE_STATUS),
    ]
    assert pending[0].files == FILES and pending[0].summary == "A garden"

    approved = env.registry.resolve_project_proposal(OWNER, opened.proposal.id, True)
    rejected = env.registry.resolve_project_proposal(
        OWNER, closed.proposal.id, False, note="Not yet"
    )
    assert isinstance(approved, Resolved) and isinstance(rejected, Resolved)
    assert approved.proposal.state is ProposalState.APPROVED
    assert rejected.proposal.state is ProposalState.REJECTED
    assert _project_status(env, "p9") is ProjectStatus.ACTIVE
    assert _project_status(env, "p1") is ProjectStatus.ACTIVE  # the rejection changed nothing
    assert env.registry.pending_project_proposals(OWNER) == []

    types = [e.type for e in env.events()]
    assert types == [
        EventType.PROJECT_PROPOSED,
        EventType.PROJECT_PROPOSED,
        EventType.PROJECT_PROPOSAL_RESOLVED,
        EventType.ITEM_CREATED,
        EventType.AGENT_SCOPE_WIDENED,
        EventType.PROJECT_PROPOSAL_RESOLVED,
    ]
    assert env.verify().ok


def test_an_approved_status_proposal_moves_the_project(env: Env):
    proposed = env.registry.propose_project_status(
        ORCH, "p1", ProjectStatus.PAUSED, "Pause it", FILES
    )
    assert isinstance(proposed, Proposed) and proposed.proposal.id is not None
    result = env.registry.resolve_project_proposal(OWNER, proposed.proposal.id, True)
    assert isinstance(result, Resolved)
    assert _project_status(env, "p1") is ProjectStatus.PAUSED
    assert env.events()[-1].type is EventType.PROJECT_STATUS_CHANGED
    # the owner can now propose nothing, but a new proposal for the same project is allowed
    again = env.registry.propose_project_status(ORCH, "p1", ProjectStatus.ACTIVE, "Back", FILES)
    assert isinstance(again, Proposed)


def test_the_owner_changes_a_status_directly_and_it_is_logged(env: Env):
    result = env.registry.change_project_status(OWNER, "p1", ProjectStatus.ARCHIVED)
    assert isinstance(result, Created)
    assert _project_status(env, "p1") is ProjectStatus.ARCHIVED
    assert env.events()[-1].type is EventType.PROJECT_STATUS_CHANGED
    assert env.verify().ok


def test_an_unknown_proposal_is_not_found(env: Env):
    result = env.registry.resolve_project_proposal(OWNER, 999, True)
    assert _code(result) is RejectionCode.NOT_FOUND


# --- Review Focus 2: nobody but the owner decides, and the orchestrator alone proposes ---------


def _proposed_id(env: Env) -> int:
    proposed = env.registry.propose_open_project(ORCH, GARDEN, "A garden", FILES)
    assert isinstance(proposed, Proposed) and proposed.proposal.id is not None
    return proposed.proposal.id


OWNER_ONLY: dict[str, Callable[[Env, Actor, int], Any]] = {
    "approve": lambda env, actor, pid: env.registry.resolve_project_proposal(actor, pid, True),
    "reject": lambda env, actor, pid: env.registry.resolve_project_proposal(
        actor, pid, False, note="No"
    ),
    "change-status": lambda env, actor, pid: env.registry.change_project_status(
        actor, "p1", ProjectStatus.ARCHIVED
    ),
    "create-project": lambda env, actor, pid: env.registry.create_project(
        actor, Project("px", "X", "Dev")
    ),
}


@pytest.mark.parametrize("operation", list(OWNER_ONLY))
@pytest.mark.parametrize("actor", [ORCH, SUB, A1, SYSTEM], ids=["orch", "sub", "agent", "system"])
def test_only_the_owner_decides_and_nothing_is_written_otherwise(
    env: Env, actor: Actor, operation: str
):
    pid = _proposed_id(env)
    before = env.snapshot()
    result = OWNER_ONLY[operation](env, actor, pid)
    assert _code(result) is RejectionCode.NOT_PERMITTED
    assert env.snapshot() == before


@pytest.mark.parametrize("actor", [SUB, A1, SYSTEM, OWNER], ids=["sub", "agent", "system", "owner"])
def test_only_the_plain_orchestrator_proposes(env: Env, actor: Actor):
    before = env.snapshot()
    results = (
        env.registry.propose_open_project(actor, GARDEN, "A garden", FILES),
        env.registry.propose_project_status(actor, "p1", ProjectStatus.PAUSED, "Pause", FILES),
    )
    for result in results:
        assert _code(result) is RejectionCode.NOT_PERMITTED
    assert env.snapshot() == before


def test_a_pending_proposal_is_visible_only_to_the_owner_and_its_author(env: Env):
    _proposed_id(env)
    other = Actor(ActorKind.ORCHESTRATOR, "o2")
    assert len(env.registry.pending_project_proposals(OWNER)) == 1
    assert len(env.registry.pending_project_proposals(ORCH)) == 1
    assert env.registry.pending_project_proposals(other) == []
    for actor in (SUB, A1, SYSTEM):
        assert env.registry.pending_project_proposals(actor) == []


# --- Review Focus 3 and 5: stale ids, duplicates and rollbacks --------------------------------


def test_a_second_pending_proposal_for_a_project_is_refused_until_the_first_is_resolved(env: Env):
    first = env.registry.propose_project_status(ORCH, "p1", ProjectStatus.PAUSED, "A", FILES)
    assert isinstance(first, Proposed) and first.proposal.id is not None
    before = env.snapshot()
    second = env.registry.propose_project_status(ORCH, "p1", ProjectStatus.QUEUED, "B", FILES)
    assert _code(second) is RejectionCode.DUPLICATE_REQUEST
    assert env.snapshot() == before
    env.registry.resolve_project_proposal(OWNER, first.proposal.id, False, note="No")
    assert isinstance(
        env.registry.propose_project_status(ORCH, "p1", ProjectStatus.QUEUED, "B", FILES), Proposed
    )


def test_a_proposal_cannot_open_an_id_that_exists(env: Env):
    before = env.snapshot()
    for taken in ("p1", "e1"):
        result = env.registry.propose_open_project(ORCH, Project(taken, "X", "Dev"), "Why", FILES)
        assert _code(result) is RejectionCode.ALREADY_EXISTS
    assert env.snapshot() == before


def test_approving_after_the_id_was_taken_fails_and_leaves_the_proposal_pending(env: Env):
    pid = _proposed_id(env)
    env.registry.create_project(OWNER, GARDEN)
    before = env.snapshot()
    result = env.registry.resolve_project_proposal(OWNER, pid, True)
    assert _code(result) is RejectionCode.ALREADY_EXISTS
    assert env.snapshot() == before
    assert len(env.registry.pending_project_proposals(OWNER)) == 1
    rejected = env.registry.resolve_project_proposal(OWNER, pid, False, note="Taken")
    assert isinstance(rejected, Resolved)


def test_a_resolved_proposal_cannot_be_resolved_twice(env: Env):
    pid = _proposed_id(env)
    env.registry.resolve_project_proposal(OWNER, pid, False, note="No")
    before = env.snapshot()
    result = env.registry.resolve_project_proposal(OWNER, pid, True)
    assert _code(result) is RejectionCode.REQUEST_NOT_PENDING
    assert env.snapshot() == before


def test_rejecting_needs_a_note_and_a_blank_summary_or_file_is_refused(env: Env):
    pid = _proposed_id(env)
    before = env.snapshot()
    assert _code(env.registry.resolve_project_proposal(OWNER, pid, False)) is (
        RejectionCode.REASON_REQUIRED
    )
    blank_summary = env.registry.propose_project_status(
        ORCH, "p1", ProjectStatus.PAUSED, " ", FILES
    )
    blank_file = env.registry.propose_project_status(
        ORCH, "p1", ProjectStatus.PAUSED, "Why", ("ok.md", " ")
    )
    assert _code(blank_summary) is RejectionCode.EMPTY_TEXT
    assert _code(blank_file) is RejectionCode.EMPTY_TEXT
    assert env.snapshot() == before


# --- Review Focus 6: the orchestrator registers agents only inside its scope ------------------


def test_the_orchestrator_registers_an_agent_inside_its_scope(env: Env):
    profile = AgentProfile("a9", ActorKind.AGENT, frozenset({"bug"}), frozenset({"p1"}))
    result = env.registry.register_agent(ORCH, profile)
    assert isinstance(result, Created)
    with env.engine.connect() as conn:
        assert RegistryRepository(conn).get_agent("a9") == profile
    last = env.events()[-1]
    assert (last.type, last.actor_id) == (EventType.AGENT_REGISTERED, "o1")
    assert env.verify().ok


@pytest.mark.parametrize(
    ("profile", "code"),
    [
        (
            AgentProfile("a9", ActorKind.AGENT, frozenset({"bug"}), frozenset({"p1", "p2"})),
            RejectionCode.OUT_OF_SCOPE,
        ),
        (
            AgentProfile("a9", ActorKind.AGENT, frozenset({"bug", "feature"}), frozenset({"p1"})),
            RejectionCode.OUT_OF_SCOPE,
        ),
        (
            AgentProfile("o9", ActorKind.ORCHESTRATOR, frozenset({"bug"}), frozenset({"p1"})),
            RejectionCode.FIELD_NOT_ALLOWED,
        ),
        (
            AgentProfile("a1", ActorKind.AGENT, frozenset({"bug"}), frozenset({"p1"})),
            RejectionCode.ALREADY_EXISTS,
        ),
        (
            AgentProfile("o1", ActorKind.AGENT, frozenset({"bug"}), frozenset({"p1"})),
            RejectionCode.ALREADY_EXISTS,
        ),
    ],
    ids=["extra-project", "extra-type", "orchestrator-kind", "existing-agent", "own-id"],
)
def test_the_orchestrator_cannot_grant_more_than_it_holds_or_replace_a_profile(
    env: Env, profile: AgentProfile, code: RejectionCode
):
    before = env.snapshot()
    assert _code(env.registry.register_agent(ORCH, profile)) is code
    assert env.snapshot() == before


@pytest.mark.parametrize("actor", [SUB, A1, SYSTEM], ids=["sub", "agent", "system"])
def test_nobody_else_registers_a_profile(env: Env, actor: Actor):
    before = env.snapshot()
    profile = AgentProfile("a9", ActorKind.AGENT, frozenset({"bug"}), frozenset({"p1"}))
    assert _code(env.registry.register_agent(actor, profile)) is RejectionCode.NOT_PERMITTED
    assert env.snapshot() == before


def test_an_orchestrator_without_a_stored_profile_registers_nothing(env: Env):
    ghost = Actor(ActorKind.ORCHESTRATOR, "ghost")
    profile = AgentProfile("a9", ActorKind.AGENT, frozenset(), frozenset())
    before = env.snapshot()
    assert _code(env.registry.register_agent(ghost, profile)) is RejectionCode.NOT_PERMITTED
    assert env.snapshot() == before


def test_the_orchestrator_creates_epics_but_its_subagent_does_not(env: Env):
    assert isinstance(env.registry.create_epic(ORCH, Epic("e9", "p1", "Goal")), Created)
    before = env.snapshot()
    result = env.registry.create_epic(SUB, Epic("e8", "p1", "Goal"))
    assert _code(result) is RejectionCode.NOT_PERMITTED
    assert env.snapshot() == before


# --- the orchestrator's own scope bounds epics, status proposals and the queue it hands out ----


def test_the_orchestrator_cannot_create_an_epic_outside_its_projects(env: Env):
    before = env.snapshot()
    result = env.registry.create_epic(ORCH, Epic("e9", "p2", "Goal"))  # `o1` holds only p1
    assert _code(result) is RejectionCode.OUT_OF_SCOPE
    assert env.snapshot() == before


def test_the_orchestrator_cannot_propose_a_status_for_a_project_it_does_not_hold(env: Env):
    before = env.snapshot()
    for project_id in ("p2", "ghost"):  # an unknown project answers the same: nothing to probe
        result = env.registry.propose_project_status(
            ORCH, project_id, ProjectStatus.ARCHIVED, "Why", FILES
        )
        assert _code(result) is RejectionCode.OUT_OF_SCOPE
    assert env.snapshot() == before


def test_the_orchestrator_cannot_hand_out_a_longer_queue_than_its_own(env: Env):
    before = env.snapshot()
    too_long = AgentProfile(
        "a9", ActorKind.AGENT, frozenset({"bug"}), frozenset({"p1"}), queue_limit=4
    )
    assert _code(env.registry.register_agent(ORCH, too_long)) is RejectionCode.OUT_OF_SCOPE
    assert env.snapshot() == before
    fits = AgentProfile("a9", ActorKind.AGENT, frozenset({"bug"}), frozenset({"p1"}), queue_limit=3)
    assert isinstance(env.registry.register_agent(ORCH, fits), Created)


def test_an_orchestrator_without_a_stored_profile_proposes_and_creates_nothing(env: Env):
    ghost = Actor(ActorKind.ORCHESTRATOR, "ghost")
    before = env.snapshot()
    results = (
        env.registry.propose_open_project(ghost, GARDEN, "A garden", FILES),
        env.registry.propose_project_status(ghost, "p1", ProjectStatus.PAUSED, "Pause", FILES),
        env.registry.create_epic(ghost, Epic("e9", "p1", "Goal")),
    )
    for result in results:
        assert _code(result) is RejectionCode.NOT_PERMITTED
    assert env.snapshot() == before
