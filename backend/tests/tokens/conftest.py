from collections.abc import Iterator
from datetime import UTC, datetime

import pytest
from sqlalchemy import Connection

from kairos.domain.actor import ActorKind, AgentProfile
from kairos.domain.tokens import AgentToken
from kairos.features.registry.repository import RegistryRepository
from kairos.features.tokens.repository import TokenRepository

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
