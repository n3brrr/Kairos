"""Project proposals: the orchestrator asks, the owner decides (design §6.6, ADR-0007).

A proposal to open a project or to change a project's status changes nothing until the owner
approves it. It carries a summary and the files involved so the owner can decide like on a pull
request. The owner never proposes (it acts directly with `decide_change_project_status` or by
creating the project); a subagent of the orchestrator never proposes either.
"""

from dataclasses import dataclass, replace
from enum import StrEnum

from kairos.domain.actor import Actor, ActorKind, AgentProfile, effective_kind
from kairos.domain.decision import Rejected, RejectionCode
from kairos.domain.events import Event, EventType
from kairos.domain.model import is_blank
from kairos.domain.registry import (
    Created,
    Project,
    holds_orchestrator_profile,
    is_plain_orchestrator,
)
from kairos.domain.status import ProjectStatus


class ProposalKind(StrEnum):
    OPEN_PROJECT = "open_project"
    CHANGE_STATUS = "change_status"


class ProposalState(StrEnum):
    PENDING = "pending"
    APPROVED = "approved"
    REJECTED = "rejected"


@dataclass(frozen=True)
class ProjectProposal:
    """`OPEN_PROJECT` carries `title` and `area`; `CHANGE_STATUS` carries `target_status`."""

    project_id: str
    kind: ProposalKind
    requested_by: str
    summary: str
    files: tuple[str, ...]
    title: str | None = None
    area: str | None = None
    target_status: ProjectStatus | None = None
    state: ProposalState = ProposalState.PENDING
    note: str | None = None
    via: str | None = None
    id: int | None = None


@dataclass(frozen=True)
class Proposed:
    proposal: ProjectProposal
    events: tuple[Event, ...]


@dataclass(frozen=True)
class Resolved:
    """The resolved proposal, the project to save (`None` when rejected) and the events."""

    proposal: ProjectProposal
    project: Project | None
    events: tuple[Event, ...]
    profile: AgentProfile | None = None
    """The proposer with the opened project added to its scope, to save; `None` otherwise."""


def _may_propose(actor: Actor, registrar: AgentProfile | None) -> Rejected | None:
    if not holds_orchestrator_profile(actor, registrar):
        return Rejected(RejectionCode.NOT_PERMITTED, "Only the orchestrator proposes.")
    return None


def _owner_only(actor: Actor) -> Rejected | None:
    if effective_kind(actor) is not ActorKind.OWNER:
        return Rejected(RejectionCode.NOT_PERMITTED, "Only the owner decides this.")
    return None


def _bad_text(summary: str, files: tuple[str, ...]) -> Rejected | None:
    if is_blank(summary):
        return Rejected(RejectionCode.EMPTY_TEXT, "A proposal needs a summary.")
    if any(is_blank(path) for path in files):
        return Rejected(RejectionCode.EMPTY_TEXT, "A file entry cannot be blank.")
    return None


def decide_propose_open_project(
    actor: Actor,
    project: Project,
    summary: str,
    files: tuple[str, ...],
    id_taken: bool,
    pending: bool,
    registrar: AgentProfile | None = None,
) -> Proposed | Rejected:
    """Any orchestrator may propose a new project: it is not in anyone's scope yet."""
    if (refusal := _may_propose(actor, registrar)) is not None:
        return refusal
    if (refusal := _bad_text(summary, files)) is not None:
        return refusal
    if is_blank(project.id) or is_blank(project.title) or is_blank(project.area):
        return Rejected(RejectionCode.EMPTY_TEXT, "A project needs an id, a title and an area.")
    if id_taken:
        return Rejected(RejectionCode.ALREADY_EXISTS, "That id is already in use.")
    if pending:
        return Rejected(RejectionCode.DUPLICATE_REQUEST, "A proposal is already pending.")
    proposal = ProjectProposal(
        project.id,
        ProposalKind.OPEN_PROJECT,
        actor.id,
        summary,
        files,
        title=project.title,
        area=project.area,
    )
    payload: dict[str, object] = {
        "kind": proposal.kind.value,
        "summary": summary,
        "files": list(files),
        "title": project.title,
        "area": project.area,
    }
    return Proposed(proposal, (Event(EventType.PROJECT_PROPOSED, project.id, actor, payload),))


def decide_propose_project_status(
    actor: Actor,
    project: Project | None,
    project_id: str,
    target: ProjectStatus,
    summary: str,
    files: tuple[str, ...],
    pending: bool,
    registrar: AgentProfile | None = None,
) -> Proposed | Rejected:
    """Only about a project the orchestrator holds; checked before the project is looked up."""
    if (refusal := _may_propose(actor, registrar)) is not None:
        return refusal
    assert registrar is not None
    if project_id not in registrar.allowed_project_ids:
        return Rejected(RejectionCode.OUT_OF_SCOPE, "That project is outside your scope.")
    if (refusal := _bad_text(summary, files)) is not None:
        return refusal
    if project is None:
        return Rejected(RejectionCode.NOT_FOUND, f"No project {project_id}.")
    if project.status is target:
        return Rejected(RejectionCode.WRONG_STATUS, f"The project is already {target.value}.")
    if pending:
        return Rejected(RejectionCode.DUPLICATE_REQUEST, "A proposal is already pending.")
    proposal = ProjectProposal(
        project_id,
        ProposalKind.CHANGE_STATUS,
        actor.id,
        summary,
        files,
        target_status=target,
    )
    payload: dict[str, object] = {
        "kind": proposal.kind.value,
        "summary": summary,
        "files": list(files),
        "from": project.status.value,
        "to": target.value,
    }
    return Proposed(proposal, (Event(EventType.PROJECT_PROPOSED, project_id, actor, payload),))


def decide_resolve_project_proposal(
    actor: Actor,
    proposal: ProjectProposal | None,
    approve: bool,
    note: str | None,
    project: Project | None,
    id_taken: bool,
    proposer: AgentProfile | None = None,
) -> Resolved | Rejected:
    """The owner approves or rejects a pending proposal; rejecting needs a note.

    `proposal` is `None` when the id matches nothing; a non-owner is refused before that is
    revealed. `project` is the stored project the proposal names (`None` if there is none)
    and `id_taken` says whether any item already uses the id of a project to be opened: both
    are re-checked here because they may have changed since the proposal was made. Approving the
    opening of a project also gives it to `proposer`, the stored profile of whoever asked: the
    owner's approval is what grants it (slice 6 design §2).
    """
    if (refusal := _owner_only(actor)) is not None:
        return refusal
    if proposal is None:
        return Rejected(RejectionCode.NOT_FOUND, "No such proposal.")
    if proposal.state is not ProposalState.PENDING:
        return Rejected(RejectionCode.REQUEST_NOT_PENDING, "The proposal was already resolved.")
    if not approve and is_blank(note):
        return Rejected(RejectionCode.REASON_REQUIRED, "Rejecting a proposal needs a note.")
    resolved_event = Event(
        EventType.PROJECT_PROPOSAL_RESOLVED,
        proposal.project_id,
        actor,
        {"kind": proposal.kind.value, "approved": approve},
        reason=note,
    )
    if not approve:
        rejected = replace(proposal, state=ProposalState.REJECTED, note=note)
        return Resolved(rejected, None, (resolved_event,))
    approved = replace(proposal, state=ProposalState.APPROVED, note=note)
    if proposal.kind is ProposalKind.OPEN_PROJECT:
        if id_taken:
            return Rejected(RejectionCode.ALREADY_EXISTS, "That id is already in use.")
        assert proposal.title is not None and proposal.area is not None
        opened = Project(proposal.project_id, proposal.title, proposal.area, ProjectStatus.ACTIVE)
        created = Event(
            EventType.ITEM_CREATED,
            proposal.project_id,
            actor,
            {"kind": "project", "title": proposal.title, "proposed_by": proposal.requested_by},
        )
        if proposer is None or proposer.id != proposal.requested_by:
            return Resolved(approved, opened, (resolved_event, created))
        wider = replace(
            proposer, allowed_project_ids=proposer.allowed_project_ids | {proposal.project_id}
        )
        widened = Event(
            EventType.AGENT_SCOPE_WIDENED,
            proposer.id,
            actor,
            {"project_ids": [proposal.project_id], "task_types": []},
        )
        return Resolved(approved, opened, (resolved_event, created, widened), wider)
    assert proposal.target_status is not None
    if project is None:
        return Rejected(RejectionCode.NOT_FOUND, f"No project {proposal.project_id}.")
    if project.status is proposal.target_status:
        return Rejected(RejectionCode.WRONG_STATUS, "The project already has that status.")
    changed = Event(
        EventType.PROJECT_STATUS_CHANGED,
        proposal.project_id,
        actor,
        {"from": project.status.value, "to": proposal.target_status.value},
    )
    moved = replace(project, status=proposal.target_status)
    return Resolved(approved, moved, (resolved_event, changed))


def decide_change_project_status(
    actor: Actor, project: Project | None, target: ProjectStatus
) -> Created[Project] | Rejected:
    """The owner moves a project to any other status directly."""
    if (refusal := _owner_only(actor)) is not None:
        return refusal
    if project is None:
        return Rejected(RejectionCode.NOT_FOUND, "No such project.")
    if project.status is target:
        return Rejected(RejectionCode.WRONG_STATUS, f"The project is already {target.value}.")
    event = Event(
        EventType.PROJECT_STATUS_CHANGED,
        project.id,
        actor,
        {"from": project.status.value, "to": target.value},
    )
    return Created(replace(project, status=target), (event,))


def visible_proposals(actor: Actor, pending: list[ProjectProposal]) -> list[ProjectProposal]:
    """The owner sees every pending proposal, the orchestrator only its own, nobody else any."""
    if effective_kind(actor) is ActorKind.OWNER:
        return list(pending)
    if is_plain_orchestrator(actor):
        return [p for p in pending if p.requested_by == actor.id]
    return []
