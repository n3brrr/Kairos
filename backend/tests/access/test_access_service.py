"""Asking for access and deciding it, against a real database (slice 6 design §1)."""

import hashlib
import json
from datetime import UTC, datetime, timedelta
from itertools import count

import pytest
from sqlalchemy import Engine, text

from kairos.domain.access import PENDING_LIMIT, AccessKind, AccessRequest, AccessState
from kairos.domain.actor import Actor, ActorKind, AgentProfile
from kairos.domain.decision import Rejected, RejectionCode
from kairos.domain.registry import Project
from kairos.features.access.service import AccessService
from kairos.features.history.verify import verify_chain
from kairos.features.registry.repository import RegistryRepository
from kairos.features.registry.service import RegistryService
from kairos.features.tokens.service import TokenService

OWNER = Actor(ActorKind.OWNER, "owner")
NOW = datetime(2026, 12, 7, 12, 0, tzinfo=UTC)


class Clock:
    def __init__(self) -> None:
        self.now = NOW

    def __call__(self) -> datetime:
        return self.now


def secret(n: int = 1) -> str:
    return f"kai_{n:043d}"


def digest(value: str) -> str:
    return hashlib.sha256(value.encode()).hexdigest()


class Kit:
    def __init__(self, engine: Engine) -> None:
        ids = count(1)

        def new_id() -> str:
            return f"id{next(ids):030d}"

        self.engine = engine
        self.clock = Clock()
        self.access = AccessService(engine, self.clock, new_id)
        self.tokens = TokenService(engine, self.clock, new_id)
        self.registry = RegistryService(engine, self.clock, new_id)
        made = self.registry.create_project(OWNER, Project("p1", "Kairos", "Development"))
        assert not isinstance(made, Rejected), made

    def ask(self, agent_id: str = "builder", n: int = 1, projects: tuple[str, ...] = ("p1",)):
        return self.access.request_enrolment(
            agent_id,
            ActorKind.AGENT,
            frozenset({"chore"}),
            frozenset(projects),
            digest(secret(n)),
        )

    def asked(self, agent_id: str = "builder", n: int = 1, **more: tuple[str, ...]) -> str:
        request = self.ask(agent_id, n, **more)
        assert isinstance(request, AccessRequest), request
        return request.id

    def count(self, table: str) -> int:
        with self.engine.connect() as conn:
            return conn.execute(text(f"SELECT count(*) FROM {table}")).scalar_one()

    def profile(self, agent_id: str) -> AgentProfile | None:
        with self.engine.connect() as conn:
            return RegistryRepository(conn).get_agent(agent_id)


@pytest.fixture
def kit(migrated_engine: Engine) -> Kit:
    return Kit(migrated_engine)


def _code(result: object) -> RejectionCode:
    assert isinstance(result, Rejected), result
    return result.code


def test_the_secret_works_only_once_the_owner_approves(kit: Kit):
    request_id = kit.asked()
    assert kit.tokens.authenticate(secret()) is None
    assert kit.profile("builder") is None

    decided = kit.access.resolve(OWNER, request_id, True, None)

    assert isinstance(decided, AccessRequest) and decided.state is AccessState.APPROVED
    assert kit.tokens.authenticate(secret()) == Actor(ActorKind.AGENT, "builder")
    assert kit.access.pending(OWNER) == []


def test_a_rejected_request_grants_nothing(kit: Kit):
    request_id = kit.asked()
    decided = kit.access.resolve(OWNER, request_id, False, "Who is this?")
    assert isinstance(decided, AccessRequest) and decided.state is AccessState.REJECTED
    assert kit.tokens.authenticate(secret()) is None
    assert kit.profile("builder") is None and kit.count("agent_tokens") == 0


def test_approving_after_the_owner_registered_the_id_writes_nothing(kit: Kit):
    request_id = kit.asked()
    taken = AgentProfile("builder", ActorKind.AGENT, frozenset(), frozenset())
    kit.registry.register_agent(OWNER, taken)
    events = kit.count("events")

    assert _code(kit.access.resolve(OWNER, request_id, True, None)) is RejectionCode.ALREADY_EXISTS

    assert kit.count("agent_tokens") == 0 and kit.count("events") == events
    assert kit.profile("builder") == taken


def test_an_old_screen_cannot_approve_an_expired_request(kit: Kit):
    request_id = kit.asked()
    kit.clock.now += timedelta(minutes=61)
    assert kit.access.pending(OWNER) == []
    refused = kit.access.resolve(OWNER, request_id, True, None)
    assert _code(refused) is RejectionCode.REQUEST_NOT_PENDING
    assert kit.profile("builder") is None and kit.count("agent_tokens") == 0


def test_an_unknown_project_is_named_when_approving(kit: Kit):
    request_id = kit.asked(projects=("nope",))
    refused = kit.access.resolve(OWNER, request_id, True, None)
    assert isinstance(refused, Rejected) and "nope" in refused.message
    assert kit.profile("builder") is None


def test_only_five_wait_at_once_until_they_expire(kit: Kit):
    for n in range(PENDING_LIMIT):
        kit.asked(f"agent{n}", n)
    assert _code(kit.ask("one-more", 99)) is RejectionCode.TOO_MANY_PENDING
    kit.clock.now += timedelta(minutes=61)
    kit.asked("one-more", 99)
    # The same id may ask again once its old request has expired.
    kit.asked("agent0", 98)


def test_a_secret_that_is_already_a_token_is_not_accepted_twice(kit: Kit):
    assert isinstance(kit.access.resolve(OWNER, kit.asked(), True, None), AccessRequest)
    second = kit.asked("other", 1)
    assert _code(kit.access.resolve(OWNER, second, True, None)) is RejectionCode.ALREADY_EXISTS
    assert kit.profile("other") is None


def test_an_agent_asks_for_more_and_gets_it_when_approved(kit: Kit):
    kit.registry.create_project(OWNER, Project("p2", "Other", "Research"))
    kit.access.resolve(OWNER, kit.asked(), True, None)
    actor = Actor(ActorKind.AGENT, "builder")

    request = kit.access.request_widen(actor, frozenset(), frozenset({"p2"}))
    assert isinstance(request, AccessRequest) and request.kind is AccessKind.WIDEN
    kit.clock.now += timedelta(days=2)  # asking for more does not expire
    waiting = kit.access.pending(OWNER)
    assert isinstance(waiting, list) and [r.id for r in waiting] == [request.id]
    kit.access.resolve(OWNER, request.id, True, None)

    profile = kit.profile("builder")
    assert profile is not None and profile.allowed_project_ids == {"p1", "p2"}


def test_only_the_owner_reads_the_waiting_requests(kit: Kit):
    kit.asked()
    refused = kit.access.pending(Actor(ActorKind.ORCHESTRATOR, "o1"))
    assert _code(refused) is RejectionCode.NOT_PERMITTED


def test_the_history_is_whole_and_never_holds_the_hash(kit: Kit):
    kit.access.resolve(OWNER, kit.asked(), True, None)
    with kit.engine.connect() as conn:
        assert verify_chain(conn).ok
        rows = conn.execute(text("SELECT payload FROM events")).all()
    assert all(digest(secret()) not in json.dumps(row[0]) for row in rows)
