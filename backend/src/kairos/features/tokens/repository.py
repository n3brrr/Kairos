"""Storing agent tokens. Works inside the caller's transaction, never commits.

Only the SHA-256 of a secret is stored, and no method returns it: a stored `AgentToken` has no
hash field, so a listing cannot leak one.
"""

from datetime import datetime

from sqlalchemy import Connection, RowMapping, literal_column, select, update

from kairos.adapters.db.schema import agent_tokens
from kairos.domain.tokens import AgentToken


def _when(value: str | None) -> datetime | None:
    return datetime.fromisoformat(value) if value is not None else None


def _token(row: RowMapping) -> AgentToken:
    created = _when(row["created_at"])
    assert created is not None
    return AgentToken(
        id=row["id"],
        agent_id=row["agent_id"],
        via=row["via"],
        created_at=created,
        last_used_at=_when(row["last_used_at"]),
        revoked_at=_when(row["revoked_at"]),
    )


class TokenRepository:
    def __init__(self, conn: Connection) -> None:
        self._conn = conn

    def add(self, token: AgentToken, token_hash: str) -> None:
        self._conn.execute(
            agent_tokens.insert().values(
                id=token.id,
                agent_id=token.agent_id,
                via=token.via,
                token_hash=token_hash,
                created_at=token.created_at.isoformat(),
            )
        )

    def get(self, token_id: str) -> AgentToken | None:
        row = self._conn.execute(select(agent_tokens).where(agent_tokens.c.id == token_id))
        found = row.mappings().first()
        return _token(found) if found is not None else None

    def get_by_hash(self, token_hash: str) -> AgentToken | None:
        row = self._conn.execute(
            select(agent_tokens).where(agent_tokens.c.token_hash == token_hash)
        )
        found = row.mappings().first()
        return _token(found) if found is not None else None

    def active_exists(self, agent_id: str, via: str | None) -> bool:
        found = self._conn.execute(
            select(agent_tokens.c.id).where(
                agent_tokens.c.agent_id == agent_id,
                agent_tokens.c.revoked_at.is_(None),
                (agent_tokens.c.via.is_(None) if via is None else agent_tokens.c.via == via),
            )
        ).first()
        return found is not None

    def revoke(self, token_id: str, at: datetime) -> None:
        self._conn.execute(
            update(agent_tokens)
            .where(agent_tokens.c.id == token_id)
            .values(revoked_at=at.isoformat())
        )

    def touch(self, token_id: str, at: datetime) -> None:
        self._conn.execute(
            update(agent_tokens)
            .where(agent_tokens.c.id == token_id)
            .values(last_used_at=at.isoformat())
        )

    def list_all(self) -> list[AgentToken]:
        rows = self._conn.execute(
            select(agent_tokens).order_by(literal_column("agent_tokens.rowid"))
        )
        return [_token(row) for row in rows.mappings()]
