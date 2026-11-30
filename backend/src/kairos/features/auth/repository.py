"""Storing the owner and the sessions. Works inside the caller's transaction."""

from dataclasses import dataclass
from datetime import datetime

from sqlalchemy import Connection, delete, insert, select, update

from kairos.adapters.db.schema import owner, sessions
from kairos.domain.auth import session_live

OWNER_ID = "owner"


@dataclass(frozen=True)
class OwnerRow:
    password_hash: str
    failed_attempts: int
    locked_until: datetime | None
    password_changed_at: datetime


@dataclass(frozen=True)
class SessionRow:
    id_hash: str
    csrf_hash: str
    created_at: datetime
    last_seen_at: datetime


def _when(value: str | None) -> datetime | None:
    return datetime.fromisoformat(value) if value is not None else None


class AuthRepository:
    def __init__(self, conn: Connection) -> None:
        self._conn = conn

    # --- the owner ------------------------------------------------------------------------

    def get_owner(self) -> OwnerRow | None:
        row = self._conn.execute(select(owner).where(owner.c.id == OWNER_ID)).mappings().first()
        if row is None:
            return None
        return OwnerRow(
            password_hash=row["password_hash"],
            failed_attempts=row["failed_attempts"],
            locked_until=_when(row["locked_until"]),
            password_changed_at=datetime.fromisoformat(row["password_changed_at"]),
        )

    def insert_owner(self, password_hash: str, at: datetime) -> None:
        self._conn.execute(
            insert(owner).values(
                id=OWNER_ID,
                password_hash=password_hash,
                created_at=at.isoformat(),
                password_changed_at=at.isoformat(),
            )
        )

    def set_password(self, password_hash: str, at: datetime) -> None:
        """A new password also clears the failure counter and any lock."""
        self._conn.execute(
            update(owner)
            .where(owner.c.id == OWNER_ID)
            .values(
                password_hash=password_hash,
                password_changed_at=at.isoformat(),
                failed_attempts=0,
                locked_until=None,
            )
        )

    def replace_hash(self, password_hash: str) -> None:
        """Store the same password under newer argon2 parameters."""
        self._conn.execute(
            update(owner).where(owner.c.id == OWNER_ID).values(password_hash=password_hash)
        )

    def record_failure(self, failed_attempts: int, locked_until: datetime | None) -> None:
        self._conn.execute(
            update(owner)
            .where(owner.c.id == OWNER_ID)
            .values(
                failed_attempts=failed_attempts,
                locked_until=locked_until.isoformat() if locked_until is not None else None,
            )
        )

    def reset_failures(self) -> None:
        self.record_failure(0, None)

    # --- sessions -------------------------------------------------------------------------

    def add_session(self, id_hash: str, csrf_hash: str, at: datetime) -> None:
        self._conn.execute(
            insert(sessions).values(
                id_hash=id_hash,
                csrf_hash=csrf_hash,
                created_at=at.isoformat(),
                last_seen_at=at.isoformat(),
            )
        )

    def get_session(self, id_hash: str) -> SessionRow | None:
        row = (
            self._conn.execute(select(sessions).where(sessions.c.id_hash == id_hash))
            .mappings()
            .first()
        )
        if row is None:
            return None
        return SessionRow(
            id_hash=row["id_hash"],
            csrf_hash=row["csrf_hash"],
            created_at=datetime.fromisoformat(row["created_at"]),
            last_seen_at=datetime.fromisoformat(row["last_seen_at"]),
        )

    def touch_session(self, id_hash: str, at: datetime) -> None:
        self._conn.execute(
            update(sessions)
            .where(sessions.c.id_hash == id_hash)
            .values(last_seen_at=at.isoformat())
        )

    def set_csrf_hash(self, id_hash: str, csrf_hash: str) -> None:
        self._conn.execute(
            update(sessions).where(sessions.c.id_hash == id_hash).values(csrf_hash=csrf_hash)
        )

    def delete_session(self, id_hash: str) -> bool:
        """True when a row was removed."""
        result = self._conn.execute(delete(sessions).where(sessions.c.id_hash == id_hash))
        return result.rowcount > 0

    def delete_all_sessions(self) -> None:
        self._conn.execute(delete(sessions))

    def delete_dead_sessions(self, now: datetime) -> None:
        """Remove every session past its idle or absolute limit (a handful of rows at most)."""
        rows = self._conn.execute(
            select(sessions.c.id_hash, sessions.c.created_at, sessions.c.last_seen_at)
        ).all()
        for id_hash, created_at, last_seen_at in rows:
            if not session_live(
                now, datetime.fromisoformat(created_at), datetime.fromisoformat(last_seen_at)
            ):
                self.delete_session(id_hash)
