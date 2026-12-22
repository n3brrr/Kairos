"""Registering projects, epics and agent profiles: the owner decides, the database remembers."""

from collections.abc import Callable

from sqlalchemy import Engine

from kairos.adapters.db.engine import read_connection
from kairos.adapters.runtime import Clock, NewId
from kairos.domain.actor import Actor, ActorKind, AgentProfile
from kairos.domain.decision import Rejected
from kairos.domain.proposals import (
    ProjectProposal,
    Proposed,
    Resolved,
    decide_change_project_status,
    decide_propose_open_project,
    decide_propose_project_status,
    decide_resolve_project_proposal,
    visible_proposals,
)
from kairos.domain.registry import (
    Epic,
    Project,
    RegistryDecision,
    decide_create_epic,
    decide_create_project,
    decide_register_agent,
)
from kairos.domain.status import ProjectStatus
from kairos.features.history.log import append_events
from kairos.features.registry.repository import RegistryRepository
from kairos.features.tasks.unit_of_work import UnitOfWork


def _registrar(uow: UnitOfWork, actor: Actor) -> AgentProfile | None:
    """The acting orchestrator's own stored profile; the domain decides what it allows."""
    return uow.registry.get_agent(actor.id) if actor.kind is ActorKind.ORCHESTRATOR else None


class RegistryService:
    def __init__(self, engine: Engine, clock: Clock, new_id: NewId) -> None:
        self._engine = engine
        self._clock = clock
        self._new_id = new_id

    def create_project(self, actor: Actor, project: Project) -> RegistryDecision[Project]:
        with UnitOfWork(self._engine) as uow:
            decision = decide_create_project(actor, project, uow.registry.item_exists(project.id))
            return self._finish(uow, decision, uow.registry.save_project)

    def create_epic(self, actor: Actor, epic: Epic) -> RegistryDecision[Epic]:
        with UnitOfWork(self._engine) as uow:
            decision = decide_create_epic(
                actor,
                epic,
                uow.registry.project_exists(epic.project_id),
                uow.registry.item_exists(epic.id),
                _registrar(uow, actor),
            )
            return self._finish(uow, decision, uow.registry.save_epic)

    def register_agent(self, actor: Actor, profile: AgentProfile) -> RegistryDecision[AgentProfile]:
        with UnitOfWork(self._engine) as uow:
            registrar = _registrar(uow, actor)
            decision = decide_register_agent(
                actor, profile, registrar, uow.registry.get_agent(profile.id) is not None
            )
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
                _registrar(uow, actor),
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
                _registrar(uow, actor),
            )
            return self._store_proposal(uow, decision)

    def resolve_project_proposal(
        self, actor: Actor, proposal_id: int, approve: bool, note: str | None = None
    ) -> Resolved | Rejected:
        """The owner approves or rejects a pending proposal, in one transaction."""
        with UnitOfWork(self._engine) as uow:
            proposal = uow.registry.get_proposal(proposal_id)
            project_id = proposal.project_id if proposal is not None else ""
            decision = decide_resolve_project_proposal(
                actor,
                proposal,
                approve,
                note,
                uow.registry.get_project(project_id),
                uow.registry.item_exists(project_id),
                uow.registry.get_agent(proposal.requested_by) if proposal is not None else None,
            )
            if isinstance(decision, Rejected):
                uow.rollback()
                return decision
            uow.registry.update_proposal(decision.proposal)
            if decision.project is not None:
                uow.registry.save_project(decision.project)
            if decision.profile is not None:
                uow.registry.save_agent(decision.profile)
            append_events(uow.conn, decision.events, self._clock(), self._new_id)
            return decision

    def pending_project_proposals(self, actor: Actor) -> list[ProjectProposal]:
        """What the owner has to decide; the orchestrator sees only its own."""
        with read_connection(self._engine) as conn:
            pending = RegistryRepository(conn).pending_proposals()
        return visible_proposals(actor, pending)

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
