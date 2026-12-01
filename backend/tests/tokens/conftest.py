from collections.abc import Iterator
from datetime import UTC, datetime, timedelta
from itertools import count

import pytest
from sqlalchemy import Connection, Engine

from kairos.domain.actor import ActorKind, AgentProfile
from kairos.domain.tokens import AgentToken
from kairos.features.registry.repository import RegistryRepository
from kairos.features.tokens.repository import TokenRepository
from kairos.features.tokens.service import TokenService

NOW = datetime(2026, 12, 1, 12, 0, tzinfo=UTC)


def make_token(
    token_id: str = "tok_0001", agent_id: str = "a1", via: str | None = None
) -> AgentToken:
    return AgentToken(token_id, agent_id, via, NOW, None, None)


@pytest.fixture
def repo(conn: Connection) -> Iterator[TokenRepository]:
    registry = RegistryRepository(conn)
    registry.save_agent(AgentProfile("a1", ActorKind.AGENT, frozenset({"bug"}), frozenset({"p1"})))
    registry.save_agent(
        AgentProfile("o1", ActorKind.ORCHESTRATOR, frozenset({"bug"}), frozenset({"p1"}))
    )
    yield TokenRepository(conn)


class FakeClock:
    """A clock the test moves by hand."""

    def __init__(self) -> None:
        self.now = NOW

    def __call__(self) -> datetime:
        return self.now

    def advance(self, **delta: float) -> None:
        self.now += timedelta(**delta)


@pytest.fixture
def clock() -> FakeClock:
    return FakeClock()


@pytest.fixture
def seeded(migrated_engine: Engine) -> Engine:
    """A migrated database with a worker `a1` and an orchestrator `o1`."""
    with migrated_engine.begin() as conn:
        registry = RegistryRepository(conn)
        registry.save_agent(
            AgentProfile("a1", ActorKind.AGENT, frozenset({"bug"}), frozenset({"p1"}))
        )
        registry.save_agent(
            AgentProfile("o1", ActorKind.ORCHESTRATOR, frozenset({"bug"}), frozenset({"p1"}))
        )
    return migrated_engine


@pytest.fixture
def service(seeded: Engine, clock: FakeClock) -> TokenService:
    ids = count(1)
    secrets_ = count(1)
    return TokenService(
        seeded,
        clock,
        lambda: f"id{next(ids):030d}",
        lambda: f"kai_{next(secrets_):043d}",
    )
