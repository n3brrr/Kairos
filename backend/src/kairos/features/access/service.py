"""Access requests: ask, list and decide, each write in one transaction with its events.

The rules live in `domain/access.py`. Approving an enrolment saves the profile and stores the
token under the hash the request brought: the server never sees the secret (ADR-0009).
"""

from sqlalchemy import Engine

from kairos.adapters.db.engine import read_connection
from kairos.adapters.runtime import Clock, NewId
from kairos.domain.access import (
    AccessKind,
    AccessRequest,
    decide_request_enrolment,
    decide_request_widen,
    decide_resolve_access,
    is_expired,
)
from kairos.domain.actor import Actor, ActorKind, effective_kind
from kairos.domain.decision import Rejected, RejectionCode
from kairos.domain.events import Event
from kairos.domain.tokens import HANDLE_PREFIX, AgentToken, decide_issue_token
from kairos.features.access.repository import AccessRepository
from kairos.features.history.log import append_events
from kairos.features.tasks.unit_of_work import UnitOfWork

_HANDLE = "acc_"


class AccessService:
    def __init__(self, engine: Engine, clock: Clock, new_id: NewId) -> None:
        self._engine = engine
        self._clock = clock
        self._new_id = new_id

    def request_enrolment(
        self,
        agent_id: str,
        agent_kind: ActorKind,
        task_types: frozenset[str],
        project_ids: frozenset[str],
        token_hash: str,
    ) -> AccessRequest | Rejected:
        """A caller with no identity yet asks for a profile. Nothing is granted."""
        now = self._clock()
        request = AccessRequest(
            self._handle(),
            AccessKind.ENROL,
            agent_id,
            agent_kind,
            task_types,
            project_ids,
            now,
            token_hash,
        )
        with UnitOfWork(self._engine) as uow:
            uow.access.expire(now)
            pending = uow.access.pending()
            decision = decide_request_enrolment(
                request,
                uow.registry.get_agent(agent_id) is not None,
                any(r.agent_id == agent_id for r in pending),
                sum(r.kind is AccessKind.ENROL for r in pending),
            )
            return self._store(uow, request, decision)

    def request_widen(
        self, actor: Actor, task_types: frozenset[str], project_ids: frozenset[str]
    ) -> AccessRequest | Rejected:
        """An identified agent asks for more, for itself."""
        now = self._clock()
        with UnitOfWork(self._engine) as uow:
            uow.access.expire(now)
            profile = uow.registry.get_agent(actor.id)
            request = AccessRequest(
                self._handle(),
                AccessKind.WIDEN,
                actor.id,
                profile.kind if profile is not None else ActorKind.AGENT,
                task_types,
                project_ids,
                now,
            )
            decision = decide_request_widen(
                actor,
                profile,
                request,
                any(r.agent_id == actor.id for r in uow.access.pending()),
            )
            return self._store(uow, request, decision)

    def resolve(
        self, actor: Actor, request_id: str, approve: bool, note: str | None
    ) -> AccessRequest | Rejected:
        """The owner approves or rejects."""
        now = self._clock()
        with UnitOfWork(self._engine) as uow:
            request = uow.access.get(request_id)
            decision = decide_resolve_access(
                actor,
                request,
                approve,
                note,
                uow.registry.get_agent(request.agent_id) if request is not None else None,
                frozenset(project.id for project in uow.registry.list_projects()),
                uow.access.known_task_types(),
                now,
            )
            if isinstance(decision, Rejected):
                uow.rollback()
                return decision
            events = list(decision.events)
            if decision.profile is not None:
                uow.registry.save_agent(decision.profile)
            token_hash = decision.request.token_hash
            if decision.profile is not None and token_hash is not None:
                if uow.tokens.get_by_hash(token_hash) is not None:
                    uow.rollback()
                    return Rejected(RejectionCode.ALREADY_EXISTS, "That secret is already used.")
                token_id = HANDLE_PREFIX + self._new_id()[-16:]
                issued = decide_issue_token(actor, token_id, decision.profile, None, False)
                if isinstance(issued, Rejected):
                    uow.rollback()
                    return issued
                uow.tokens.add(
                    AgentToken(token_id, decision.profile.id, None, now, None, None), token_hash
                )
                events.append(issued)
            uow.access.record(decision.request)
            append_events(uow.conn, events, now, self._new_id)
            return decision.request

    def pending(self, actor: Actor) -> list[AccessRequest] | Rejected:
        """What the owner has to decide."""
        if effective_kind(actor) is not ActorKind.OWNER:
            return Rejected(RejectionCode.NOT_PERMITTED, "Only the owner reads these.")
        now = self._clock()
        with read_connection(self._engine) as conn:
            return [r for r in AccessRepository(conn).pending() if not is_expired(r, now)]

    def _handle(self) -> str:
        return _HANDLE + self._new_id()[-16:]

    def _store(
        self, uow: UnitOfWork, request: AccessRequest, decision: Event | Rejected
    ) -> AccessRequest | Rejected:
        if isinstance(decision, Rejected):
            uow.rollback()
            return decision
        uow.access.add(request)
        append_events(uow.conn, [decision], request.requested_at, self._new_id)
        return request
