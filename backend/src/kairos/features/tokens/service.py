"""Agent tokens: issue, revoke, list and turn a bearer secret into an `Actor`.

Each write is one transaction with its event (ADR-0006). Only the SHA-256 of a secret is stored
and the secret is returned once, by `issue`: no event, listing, log line or `repr` holds it. The
rules live in `domain/tokens.py`; this module loads the facts they need and stores what they
decide. A secret is 256 bits of randomness, so a plain hash is enough and the lookup stays fast
(design: slice 4 §4).
"""

import hashlib
import secrets
from collections.abc import Callable
from dataclasses import dataclass, field, replace

from sqlalchemy import Engine
from sqlalchemy.exc import IntegrityError

from kairos.adapters.db.engine import read_connection
from kairos.adapters.runtime import Clock, NewId
from kairos.domain.actor import Actor
from kairos.domain.decision import Rejected, RejectionCode
from kairos.domain.tokens import (
    HANDLE_PREFIX,
    TOKEN_PREFIX,
    AgentToken,
    actor_for,
    decide_issue_token,
    decide_list_tokens,
    decide_revoke_token,
    should_touch,
    well_formed,
)
from kairos.features.history.log import append_events
from kairos.features.registry.repository import RegistryRepository
from kairos.features.tasks.unit_of_work import UnitOfWork
from kairos.features.tokens.repository import TokenRepository


def default_secret() -> str:
    """A fresh secret: `kai_` and 256 bits of randomness as 43 URL-safe characters."""
    return TOKEN_PREFIX + secrets.token_urlsafe(32)


def _digest(secret: str) -> str:
    return hashlib.sha256(secret.encode()).hexdigest()


@dataclass(frozen=True)
class Issued:
    """A new token. `secret` is shown once to the owner and is never stored or repeated."""

    token_id: str
    agent_id: str
    via: str | None
    secret: str = field(repr=False)


class TokenService:
    def __init__(
        self,
        engine: Engine,
        clock: Clock,
        new_id: NewId,
        new_secret: Callable[[], str] = default_secret,
    ) -> None:
        self._engine = engine
        self._clock = clock
        self._new_id = new_id
        self._new_secret = new_secret

    def issue(self, actor: Actor, agent_id: str, via: str | None = None) -> Issued | Rejected:
        secret = self._new_secret()
        now = self._clock()
        token_id = HANDLE_PREFIX + self._new_id()[-16:]
        with UnitOfWork(self._engine) as uow:
            decision = decide_issue_token(
                actor,
                token_id,
                uow.registry.get_agent(agent_id),
                via,
                uow.tokens.active_exists(agent_id, via),
            )
            if isinstance(decision, Rejected):
                uow.rollback()
                return decision
            try:
                token = AgentToken(token_id, agent_id, via, now, None, None)
                uow.tokens.add(token, _digest(secret))
                append_events(uow.conn, [decision], now, self._new_id)
            except IntegrityError as error:
                uow.rollback()
                message = str(error.orig)
                if "one_active_token_per_agent_via" in message or "agent_tokens" in message:
                    return Rejected(
                        RejectionCode.ALREADY_EXISTS, "That agent already has an active token."
                    )
                raise
        return Issued(token_id, agent_id, via, secret)

    def revoke(self, actor: Actor, token_id: str) -> AgentToken | Rejected:
        now = self._clock()
        with UnitOfWork(self._engine) as uow:
            token = uow.tokens.get(token_id)
            decision = decide_revoke_token(actor, token)
            if isinstance(decision, Rejected):
                uow.rollback()
                return decision
            assert token is not None  # `decide_revoke_token` refuses an unknown token
            uow.tokens.revoke(token_id, now)
            append_events(uow.conn, [decision], now, self._new_id)
            return replace(token, revoked_at=now)

    def list_tokens(self, actor: Actor) -> list[AgentToken] | Rejected:
        if (refusal := decide_list_tokens(actor)) is not None:
            return refusal
        with read_connection(self._engine) as conn:
            return TokenRepository(conn).list_all()

    def authenticate(self, bearer: str) -> Actor | None:
        """The actor a bearer secret speaks for, or `None`. Nothing is cached: a token revoked a
        moment ago already fails here."""
        if not well_formed(bearer):
            return None
        now = self._clock()
        with read_connection(self._engine) as conn:
            token = TokenRepository(conn).get_by_hash(_digest(bearer))
            if token is None or token.revoked_at is not None:
                return None
            profile = RegistryRepository(conn).get_agent(token.agent_id)
        if profile is None:
            return None
        if should_touch(now, token.last_used_at):
            with UnitOfWork(self._engine) as uow:
                uow.tokens.touch(token.id, now)
        return actor_for(profile, token)
