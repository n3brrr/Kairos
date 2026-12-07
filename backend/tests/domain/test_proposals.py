from collections.abc import Callable
from dataclasses import replace
from typing import Any

import pytest

from kairos.domain.actor import Actor, ActorKind, AgentProfile
from kairos.domain.decision import Rejected, RejectionCode
from kairos.domain.events import EventType
from kairos.domain.proposals import (
    ProjectProposal,
    ProposalKind,
    ProposalState,
    Proposed,
    Resolved,
    decide_change_project_status,
    decide_propose_open_project,
    decide_propose_project_status,
    decide_resolve_project_proposal,
    visible_proposals,
)
from kairos.domain.registry import Created, Project
from kairos.domain.status import ProjectStatus

OWNER = Actor(ActorKind.OWNER, "owner")
ORCHESTRATOR = Actor(ActorKind.ORCHESTRATOR, "o1")
SUBAGENT = Actor(ActorKind.ORCHESTRATOR, "o1", via="sub")
AGENT = Actor(ActorKind.AGENT, "a1")
SYSTEM = Actor(ActorKind.SYSTEM, "sys")
ACTORS = {
    "owner": OWNER,
    "orchestrator": ORCHESTRATOR,
    "subagent": SUBAGENT,
    "agent": AGENT,
    "system": SYSTEM,
}

NEW_PROJECT = Project("p9", "Garden", "Personal")
EXISTING = Project("p1", "Kairos", "Development")
FILES = ("docs/plan.md", "backend/src/app.py")
# What the orchestrator holds: it may propose only about p1, and open any new project.
REGISTRAR = AgentProfile("o1", ActorKind.ORCHESTRATOR, frozenset({"bug"}), frozenset({"p1"}))


def _code(decision: Any) -> RejectionCode:
    assert isinstance(decision, Rejected), decision
    return decision.code


def propose_open(
    actor: Actor,
    *,
    project: Project = NEW_PROJECT,
    summary: str = "A garden project",
    files: tuple[str, ...] = FILES,
    id_taken: bool = False,
    pending: bool = False,
    registrar: AgentProfile | None = REGISTRAR,
):
    return decide_propose_open_project(actor, project, summary, files, id_taken, pending, registrar)


def propose_status(
    actor: Actor,
    *,
    project: Project | None = EXISTING,
    target: ProjectStatus = ProjectStatus.ARCHIVED,
    summary: str = "Done, close it",
    files: tuple[str, ...] = FILES,
    pending: bool = False,
    project_id: str = "p1",
    registrar: AgentProfile | None = REGISTRAR,
):
    return decide_propose_project_status(
        actor, project, project_id, target, summary, files, pending, registrar
    )


OPEN_PROPOSAL = ProjectProposal(
    "p9",
    ProposalKind.OPEN_PROJECT,
    "o1",
    "A garden project",
    FILES,
    title="Garden",
    area="Personal",
)
STATUS_PROPOSAL = ProjectProposal(
    "p1",
    ProposalKind.CHANGE_STATUS,
    "o1",
    "Done, close it",
    FILES,
    target_status=ProjectStatus.ARCHIVED,
)


def resolve(
    actor: Actor,
    proposal: ProjectProposal,
    *,
    approve: bool = True,
    note: str | None = None,
    project: Project | None = EXISTING,
    id_taken: bool = False,
    proposer: AgentProfile | None = None,
):
    return decide_resolve_project_proposal(
        actor, proposal, approve, note, project, id_taken, proposer
    )


# --- who may do what -------------------------------------------------------------------------

PROPOSE_OPERATIONS: dict[str, Callable[[Actor], Any]] = {
    "open": lambda actor: propose_open(actor),
    "status": lambda actor: propose_status(actor),
}


@pytest.mark.parametrize("operation", list(PROPOSE_OPERATIONS))
@pytest.mark.parametrize("who", list(ACTORS))
def test_only_the_plain_orchestrator_proposes(who: str, operation: str):
    decision = PROPOSE_OPERATIONS[operation](ACTORS[who])
    if who == "orchestrator":
        assert isinstance(decision, Proposed)
        assert decision.proposal.requested_by == "o1"
        assert decision.proposal.state is ProposalState.PENDING
        assert len(decision.events) == 1
        assert decision.events[0].type is EventType.PROJECT_PROPOSED
        assert decision.events[0].actor == ORCHESTRATOR
    else:
        assert _code(decision) is RejectionCode.NOT_PERMITTED


OWNER_ONLY_OPERATIONS: dict[str, Callable[[Actor], Any]] = {
    "resolve-approve": lambda actor: resolve(actor, OPEN_PROPOSAL),
    "resolve-reject": lambda actor: resolve(actor, OPEN_PROPOSAL, approve=False, note="No"),
    "change-status": lambda actor: decide_change_project_status(
        actor, EXISTING, ProjectStatus.PAUSED
    ),
}


@pytest.mark.parametrize("operation", list(OWNER_ONLY_OPERATIONS))
@pytest.mark.parametrize("who", list(ACTORS))
def test_only_the_owner_resolves_a_proposal_or_changes_a_status(who: str, operation: str):
    decision = OWNER_ONLY_OPERATIONS[operation](ACTORS[who])
    if who == "owner":
        assert not isinstance(decision, Rejected), decision
    else:
        assert _code(decision) is RejectionCode.NOT_PERMITTED


# --- proposing -------------------------------------------------------------------------------


def test_an_open_proposal_records_what_the_owner_needs_to_read():
    decision = propose_open(ORCHESTRATOR)
    assert isinstance(decision, Proposed)
    proposal = decision.proposal
    assert proposal.kind is ProposalKind.OPEN_PROJECT
    assert (proposal.project_id, proposal.title, proposal.area) == ("p9", "Garden", "Personal")
    assert proposal.target_status is None
    assert proposal.files == FILES
    (event,) = decision.events
    assert event.entity_id == "p9"
    assert event.payload == {
        "kind": "open_project",
        "summary": "A garden project",
        "files": list(FILES),
        "title": "Garden",
        "area": "Personal",
    }


def test_a_status_proposal_records_the_target_status():
    decision = propose_status(ORCHESTRATOR, target=ProjectStatus.PAUSED)
    assert isinstance(decision, Proposed)
    assert decision.proposal.kind is ProposalKind.CHANGE_STATUS
    assert decision.proposal.target_status is ProjectStatus.PAUSED
    assert decision.proposal.title is None and decision.proposal.area is None
    (event,) = decision.events
    assert event.payload == {
        "kind": "change_status",
        "summary": "Done, close it",
        "files": list(FILES),
        "from": "active",
        "to": "paused",
    }


@pytest.mark.parametrize("target", list(ProjectStatus))
def test_any_other_status_can_be_proposed(target: ProjectStatus):
    current = replace(EXISTING, status=ProjectStatus.QUEUED)
    decision = propose_status(ORCHESTRATOR, project=current, target=target)
    if target is ProjectStatus.QUEUED:
        assert _code(decision) is RejectionCode.WRONG_STATUS
    else:
        assert isinstance(decision, Proposed)


@pytest.mark.parametrize("summary", ["", "   "])
def test_a_proposal_needs_a_summary(summary: str):
    assert _code(propose_open(ORCHESTRATOR, summary=summary)) is RejectionCode.EMPTY_TEXT
    assert _code(propose_status(ORCHESTRATOR, summary=summary)) is RejectionCode.EMPTY_TEXT


@pytest.mark.parametrize("files", [("a.py", ""), ("  ",), ("a.py", "\t")])
def test_a_file_entry_cannot_be_blank(files: tuple[str, ...]):
    assert _code(propose_open(ORCHESTRATOR, files=files)) is RejectionCode.EMPTY_TEXT
    assert _code(propose_status(ORCHESTRATOR, files=files)) is RejectionCode.EMPTY_TEXT


def test_a_proposal_may_list_no_files():
    assert isinstance(propose_open(ORCHESTRATOR, files=()), Proposed)


@pytest.mark.parametrize(
    "project",
    [
        Project(" ", "Garden", "Personal"),
        Project("p9", "", "Personal"),
        Project("p9", "Garden", "  "),
    ],
)
def test_an_open_proposal_needs_id_title_and_area(project: Project):
    assert _code(propose_open(ORCHESTRATOR, project=project)) is RejectionCode.EMPTY_TEXT


def test_an_open_proposal_cannot_use_a_taken_id():
    assert _code(propose_open(ORCHESTRATOR, id_taken=True)) is RejectionCode.ALREADY_EXISTS


def test_a_status_proposal_needs_an_existing_project():
    assert _code(propose_status(ORCHESTRATOR, project=None)) is RejectionCode.NOT_FOUND


def test_a_status_proposal_must_change_the_status():
    same = propose_status(ORCHESTRATOR, target=ProjectStatus.ACTIVE)
    assert _code(same) is RejectionCode.WRONG_STATUS


def test_only_one_proposal_is_pending_per_project():
    assert _code(propose_open(ORCHESTRATOR, pending=True)) is RejectionCode.DUPLICATE_REQUEST
    assert _code(propose_status(ORCHESTRATOR, pending=True)) is RejectionCode.DUPLICATE_REQUEST


# --- resolving -------------------------------------------------------------------------------


def test_approving_an_open_proposal_creates_an_active_project():
    decision = resolve(OWNER, OPEN_PROPOSAL, project=None)
    assert isinstance(decision, Resolved)
    assert decision.project == Project("p9", "Garden", "Personal", ProjectStatus.ACTIVE)
    assert decision.proposal.state is ProposalState.APPROVED
    resolved, created = decision.events
    assert resolved.type is EventType.PROJECT_PROPOSAL_RESOLVED
    assert resolved.actor == OWNER
    assert resolved.payload == {"kind": "open_project", "approved": True}
    assert created.type is EventType.ITEM_CREATED
    assert created.entity_id == "p9"
    assert created.payload == {"kind": "project", "title": "Garden", "proposed_by": "o1"}


def test_approving_a_status_proposal_changes_the_project():
    decision = resolve(OWNER, STATUS_PROPOSAL, note="Fine")
    assert isinstance(decision, Resolved)
    assert decision.project == replace(EXISTING, status=ProjectStatus.ARCHIVED)
    assert decision.proposal.note == "Fine"
    resolved, changed = decision.events
    assert resolved.reason == "Fine"
    assert changed.type is EventType.PROJECT_STATUS_CHANGED
    assert changed.entity_id == "p1"
    assert changed.payload == {"from": "active", "to": "archived"}


def test_approving_an_open_proposal_gives_its_proposer_the_project():
    decision = resolve(OWNER, OPEN_PROPOSAL, project=None, proposer=REGISTRAR)
    assert isinstance(decision, Resolved)
    assert decision.profile == replace(REGISTRAR, allowed_project_ids=frozenset({"p1", "p9"}))
    widened = decision.events[-1]
    assert widened.type is EventType.AGENT_SCOPE_WIDENED
    assert widened.entity_id == "o1"
    assert widened.actor == OWNER
    assert widened.payload == {"project_ids": ["p9"], "task_types": []}


@pytest.mark.parametrize(
    ("proposal", "approve"),
    [(OPEN_PROPOSAL, False), (STATUS_PROPOSAL, True), (STATUS_PROPOSAL, False)],
)
def test_only_an_approved_opening_widens_anyone(proposal: ProjectProposal, approve: bool):
    decision = resolve(OWNER, proposal, approve=approve, note="No", proposer=REGISTRAR)
    assert isinstance(decision, Resolved)
    assert decision.profile is None
    assert all(e.type is not EventType.AGENT_SCOPE_WIDENED for e in decision.events)


def test_a_profile_that_is_not_the_proposer_is_never_widened():
    other = replace(REGISTRAR, id="o2")
    decision = resolve(OWNER, OPEN_PROPOSAL, project=None, proposer=other)
    assert isinstance(decision, Resolved)
    assert decision.profile is None


@pytest.mark.parametrize("proposal", [OPEN_PROPOSAL, STATUS_PROPOSAL])
def test_rejecting_changes_nothing_but_the_proposal(proposal: ProjectProposal):
    decision = resolve(OWNER, proposal, approve=False, note="Not now")
    assert isinstance(decision, Resolved)
    assert decision.project is None
    assert decision.proposal.state is ProposalState.REJECTED
    assert decision.proposal.note == "Not now"
    (event,) = decision.events
    assert event.type is EventType.PROJECT_PROPOSAL_RESOLVED
    assert event.payload["approved"] is False


@pytest.mark.parametrize("note", [None, "", "  "])
def test_rejecting_needs_a_note(note: str | None):
    decision = resolve(OWNER, OPEN_PROPOSAL, approve=False, note=note)
    assert _code(decision) is RejectionCode.REASON_REQUIRED


@pytest.mark.parametrize("state", [ProposalState.APPROVED, ProposalState.REJECTED])
def test_a_resolved_proposal_cannot_be_resolved_again(state: ProposalState):
    done = replace(OPEN_PROPOSAL, state=state)
    assert _code(resolve(OWNER, done)) is RejectionCode.REQUEST_NOT_PENDING


def test_approving_an_open_proposal_fails_if_the_id_was_taken_meanwhile():
    decision = resolve(OWNER, OPEN_PROPOSAL, id_taken=True)
    assert _code(decision) is RejectionCode.ALREADY_EXISTS


def test_approving_a_status_proposal_fails_if_the_project_vanished_or_already_has_it():
    assert _code(resolve(OWNER, STATUS_PROPOSAL, project=None)) is RejectionCode.NOT_FOUND
    archived = replace(EXISTING, status=ProjectStatus.ARCHIVED)
    assert _code(resolve(OWNER, STATUS_PROPOSAL, project=archived)) is RejectionCode.WRONG_STATUS


def test_rejecting_works_even_when_the_project_is_gone():
    decision = resolve(OWNER, STATUS_PROPOSAL, approve=False, note="No", project=None)
    assert isinstance(decision, Resolved)


# --- changing a status directly --------------------------------------------------------------


@pytest.mark.parametrize("target", [s for s in ProjectStatus if s is not ProjectStatus.ACTIVE])
def test_the_owner_moves_a_project_to_any_other_status(target: ProjectStatus):
    decision = decide_change_project_status(OWNER, EXISTING, target)
    assert isinstance(decision, Created)
    assert decision.item.status is target
    (event,) = decision.events
    assert event.type is EventType.PROJECT_STATUS_CHANGED
    assert event.payload == {"from": "active", "to": target.value}


def test_changing_a_status_needs_a_project_and_a_different_status():
    assert _code(decide_change_project_status(OWNER, None, ProjectStatus.PAUSED)) is (
        RejectionCode.NOT_FOUND
    )
    assert _code(decide_change_project_status(OWNER, EXISTING, ProjectStatus.ACTIVE)) is (
        RejectionCode.WRONG_STATUS
    )


# --- an unknown proposal and who sees a pending one --------------------------------------------


def test_an_unknown_proposal_is_not_found_for_the_owner_and_not_permitted_for_the_rest():
    assert _code(decide_resolve_project_proposal(OWNER, None, True, None, None, False)) is (
        RejectionCode.NOT_FOUND
    )
    for who in ("orchestrator", "subagent", "agent", "system"):
        decision = decide_resolve_project_proposal(ACTORS[who], None, True, None, None, False)
        assert _code(decision) is RejectionCode.NOT_PERMITTED


def test_the_owner_sees_every_pending_proposal_and_the_orchestrator_only_its_own():
    mine = OPEN_PROPOSAL
    theirs = replace(STATUS_PROPOSAL, requested_by="o2")
    everything = [mine, theirs]
    assert visible_proposals(OWNER, everything) == everything
    assert visible_proposals(ORCHESTRATOR, everything) == [mine]
    for who in ("subagent", "agent", "system"):
        assert visible_proposals(ACTORS[who], everything) == []


# --- the orchestrator needs its own profile, and status proposals stay inside its projects -----


@pytest.mark.parametrize(
    "registrar",
    [
        None,
        AgentProfile("o1", ActorKind.AGENT, frozenset({"bug"}), frozenset({"p1"})),
        AgentProfile("o2", ActorKind.ORCHESTRATOR, frozenset({"bug"}), frozenset({"p1"})),
    ],
    ids=["none", "agent-profile", "other-id"],
)
def test_an_orchestrator_without_its_own_stored_profile_proposes_nothing(
    registrar: AgentProfile | None,
):
    assert _code(propose_open(ORCHESTRATOR, registrar=registrar)) is RejectionCode.NOT_PERMITTED
    assert _code(propose_status(ORCHESTRATOR, registrar=registrar)) is RejectionCode.NOT_PERMITTED


def test_a_status_proposal_outside_the_orchestrators_projects_is_out_of_scope():
    outside = propose_status(ORCHESTRATOR, project=Project("p2", "Other", "Dev"), project_id="p2")
    assert _code(outside) is RejectionCode.OUT_OF_SCOPE


def test_an_out_of_scope_proposal_does_not_reveal_whether_the_project_exists():
    ghost = propose_status(ORCHESTRATOR, project=None, project_id="p2")
    assert _code(ghost) is RejectionCode.OUT_OF_SCOPE


def test_opening_a_new_project_is_not_limited_to_the_orchestrators_projects():
    assert isinstance(propose_open(ORCHESTRATOR, project=Project("p77", "New", "Dev")), Proposed)
