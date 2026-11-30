"""Registering projects, epics and agent profiles: the owner decides, the database remembers."""

from collections.abc import Callable

from sqlalchemy import Engine

from kairos.adapters.runtime import Clock, NewId
from kairos.domain.actor import Actor, ActorKind, AgentProfile
from kairos.domain.decision import Rejected, RejectionCode
from kairos.domain.proposals import (
    ProjectProposal,
    Proposed,
    Resolved,
    decide_change_project_status,
    decide_propose_open_project,
    decide_propose_project_status,
    decide_resolve_project_proposal,
)
from kairos.domain.registry import (
    Created,
    Epic,
    Project,
    RegistryDecision,
    decide_create_epic,
    decide_create_project,
    decide_register_agent,
    is_plain_orchestrator,
)
from kairos.domain.status import ProjectStatus
from kairos.features.history.log import append_events
from kairos.features.tasks.unit_of_work import UnitOfWork


def _exists(what: str) -> Rejected:
    return Rejected(RejectionCode.ALREADY_EXISTS, f"That {what} already exists.")


class RegistryService:
    def __init__(self, engine: Engine, clock: Clock, new_id: NewId) -> None:
        self._engine = engine
        self._clock = clock
        self._new_id = new_id

    def create_project(self, actor: Actor, project: Project) -> RegistryDecision[Project]:
        with UnitOfWork(self._engine) as uow:
            decision = decide_create_project(actor, project)
            if isinstance(decision, Created) and uow.registry.item_exists(project.id):
                decision = _exists("project")
            return self._finish(uow, decision, uow.registry.save_project)

    def create_epic(self, actor: Actor, epic: Epic) -> RegistryDecision[Epic]:
        with UnitOfWork(self._engine) as uow:
            decision = decide_create_epic(actor, epic, uow.registry.project_exists(epic.project_id))
            if isinstance(decision, Created) and uow.registry.item_exists(epic.id):
                decision = _exists("epic")
            return self._finish(uow, decision, uow.registry.save_epic)

    def register_agent(self, actor: Actor, profile: AgentProfile) -> RegistryDecision[AgentProfile]:
        with UnitOfWork(self._engine) as uow:
            registrar = (
                uow.registry.get_agent(actor.id) if actor.kind is ActorKind.ORCHESTRATOR else None
            )
            decision = decide_register_agent(actor, profile, registrar)
            if isinstance(decision, Created) and uow.registry.get_agent(profile.id) is not None:
                decision = _exists("agent")
            return self._finish(uow, decision, uow.registry.save_agent)

    def change_project_status(
        self, actor: Actor, project_id: str, target: ProjectStatus
    ) -> RegistryDecision[Project]:
        """The owner moves a project to another status directly."""
        with UnitOfWork(self._engine) as uow:
            decision = decide_change_project_status(
                actor, uow.registry.get_project(project_id), target
            )
            return self._finish(uow, decision, uow.registry.save_project)

    def propose_open_project(
        self, actor: Actor, project: Project, summary: str, files: tuple[str, ...]
    ) -> Proposed | Rejected:
        """The orchestrator asks to open a project; nothing exists until the owner approves."""
        with UnitOfWork(self._engine) as uow:
            decision = decide_propose_open_project(
                actor,
                project,
                summary,
                tuple(files),
                uow.registry.item_exists(project.id),
                uow.registry.pending_proposal_exists(project.id),
            )
            return self._store_proposal(uow, decision)

    def propose_project_status(
        self,
        actor: Actor,
        project_id: str,
        target: ProjectStatus,
        summary: str,
        files: tuple[str, ...],
    ) -> Proposed | Rejected:
        """The orchestrator asks to move a project to another status."""
        with UnitOfWork(self._engine) as uow:
            decision = decide_propose_project_status(
                actor,
                uow.registry.get_project(project_id),
                project_id,
                target,
                summary,
                tuple(files),
                uow.registry.pending_proposal_exists(project_id),
            )
            return self._store_proposal(uow, decision)

    def resolve_project_proposal(
        self, actor: Actor, proposal_id: int, approve: bool, note: str | None = None
    ) -> Resolved | Rejected:
        """The owner approves or rejects a pending proposal, in one transaction."""
        with UnitOfWork(self._engine) as uow:
            proposal = uow.registry.get_proposal(proposal_id)
            if proposal is None:
                uow.rollback()
                if actor.kind is not ActorKind.OWNER:
                    return Rejected(RejectionCode.NOT_PERMITTED, "Only the owner decides this.")
                return Rejected(RejectionCode.NOT_FOUND, f"No proposal {proposal_id}.")
            decision = decide_resolve_project_proposal(
                actor,
                proposal,
                approve,
                note,
                uow.registry.get_project(proposal.project_id),
                uow.registry.item_exists(proposal.project_id),
            )
            if isinstance(decision, Rejected):
                uow.rollback()
                return decision
            uow.registry.update_proposal(decision.proposal)
            if decision.project is not None:
                uow.registry.save_project(decision.project)
            append_events(uow.conn, decision.events, self._clock(), self._new_id)
            return decision

    def pending_project_proposals(self, actor: Actor) -> list[ProjectProposal]:
        """What the owner has to decide; the orchestrator sees only its own."""
        with UnitOfWork(self._engine) as uow:
            pending = uow.registry.pending_proposals()
        if actor.kind is ActorKind.OWNER:
            return pending
        if is_plain_orchestrator(actor):
            return [p for p in pending if p.requested_by == actor.id]
        return []

    def _store_proposal(
        self, uow: UnitOfWork, decision: Proposed | Rejected
    ) -> Proposed | Rejected:
        if isinstance(decision, Rejected):
            uow.rollback()
            return decision
        stored = uow.registry.add_proposal(decision.proposal)
        append_events(uow.conn, decision.events, self._clock(), self._new_id)
        return Proposed(stored, decision.events)

    def _finish[T](
        self, uow: UnitOfWork, decision: RegistryDecision[T], save: Callable[[T], None]
    ) -> RegistryDecision[T]:
        if isinstance(decision, Rejected):
            uow.rollback()
            return decision
        save(decision.item)
        append_events(uow.conn, decision.events, self._clock(), self._new_id)
        return decision
