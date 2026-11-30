"""The owner's account and sessions: each operation is one transaction, events included (ADR-0006).

The password is verified outside the write transaction (hashing takes a moment) and the failure
counter is re-read inside it, so two attempts at the same time are both counted. The rules (the
lock schedule, the session limits, the password length) live in `domain/auth.py`.
"""

import hashlib
import hmac
import secrets
from collections.abc import Callable
from dataclasses import dataclass
from datetime import datetime
from typing import Literal

from sqlalchemy import Engine

from kairos.adapters.runtime import Clock, NewId
from kairos.domain.actor import Actor, ActorKind
from kairos.domain.auth import (
    ABSOLUTE_LIMIT,
    after_failure,
    check_new_password,
    retry_after,
    session_live,
    should_touch,
)
from kairos.domain.decision import Rejected, RejectionCode
from kairos.domain.events import Event, EventType
from kairos.features.auth.hasher import PasswordHasher
from kairos.features.auth.repository import OWNER_ID, AuthRepository
from kairos.features.history.log import append_events
from kairos.features.tasks.unit_of_work import UnitOfWork

OWNER_ACTOR = Actor(ActorKind.OWNER, OWNER_ID)
AUTH_ACTOR = Actor(ActorKind.SYSTEM, "auth")


@dataclass(frozen=True)
class Done:
    """An account change that was stored, with the events that were recorded for it."""

    events: tuple[Event, ...]


@dataclass(frozen=True)
class LoggedIn:
    """The raw tokens go to the browser once; only their hashes are stored."""

    session_token: str
    csrf_token: str
    expires_at: datetime


@dataclass(frozen=True)
class LoginRefused:
    kind: Literal["invalid", "locked"]
    retry_after: int | None


@dataclass(frozen=True)
class Session:
    id_hash: str
    csrf_hash: str
    created_at: datetime
    last_seen_at: datetime

    @property
    def expires_at(self) -> datetime:
        return self.created_at + ABSOLUTE_LIMIT


def _digest(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def default_token() -> str:
    """A 256-bit URL-safe random token."""
    return secrets.token_urlsafe(32)


class AuthService:
    def __init__(
        self,
        engine: Engine,
        clock: Clock,
        new_id: NewId,
        hasher: PasswordHasher,
        token: Callable[[], str] = default_token,
    ) -> None:
        self._engine = engine
        self._clock = clock
        self._new_id = new_id
        self._hasher = hasher
        self._token = token

    # --- the account ----------------------------------------------------------------------

    def create_owner(self, password: str) -> Done | Rejected:
        if (weak := check_new_password(password)) is not None:
            return weak
        password_hash = self._hasher.hash(password)
        now = self._clock()
        with UnitOfWork(self._engine) as uow:
            if uow.auth.get_owner() is not None:
                uow.rollback()
                return Rejected(RejectionCode.ALREADY_EXISTS, "The owner already exists.")
            uow.auth.insert_owner(password_hash, now)
            return self._record(uow, now, Event(EventType.OWNER_CREATED, OWNER_ID, OWNER_ACTOR, {}))

    def set_password(self, password: str) -> Done | Rejected:
        """Change the password, clear any lock and end every session."""
        if (weak := check_new_password(password)) is not None:
            return weak
        password_hash = self._hasher.hash(password)
        now = self._clock()
        with UnitOfWork(self._engine) as uow:
            if uow.auth.get_owner() is None:
                uow.rollback()
                return Rejected(RejectionCode.NOT_FOUND, "There is no owner yet.")
            uow.auth.set_password(password_hash, now)
            uow.auth.delete_all_sessions()
            event = Event(EventType.OWNER_PASSWORD_CHANGED, OWNER_ID, OWNER_ACTOR, {})
            return self._record(uow, now, event)

    def owner_exists(self) -> bool:
        with self._engine.connect() as conn:
            return AuthRepository(conn).get_owner() is not None

    # --- logging in -----------------------------------------------------------------------

    def login(self, password: str) -> LoggedIn | LoginRefused:
        now = self._clock()
        with self._engine.connect() as conn:
            owner = AuthRepository(conn).get_owner()
        if owner is None:
            self._hasher.dummy_verify()  # the same work as a wrong password: no way to tell
            return LoginRefused("invalid", None)
        if (wait := retry_after(now, owner.locked_until)) is not None:
            return LoginRefused("locked", wait)  # a locked account is never even checked
        correct = self._hasher.verify(owner.password_hash, password)
        with UnitOfWork(self._engine) as uow:
            current = uow.auth.get_owner()  # re-read under the write lock: a race may have locked
            if current is None:
                uow.rollback()
                return LoginRefused("invalid", None)
            if (wait := retry_after(now, current.locked_until)) is not None:
                uow.rollback()
                return LoginRefused("locked", wait)
            if not correct:
                failures, until = after_failure(now, current.failed_attempts)
                uow.auth.record_failure(failures, until)
                if until is not None:
                    lock = Event(
                        EventType.LOGIN_LOCKED,
                        OWNER_ID,
                        AUTH_ACTOR,
                        {"failed_attempts": failures, "locked_until": until.isoformat()},
                    )
                    append_events(uow.conn, [lock], now, self._new_id)
                return LoginRefused("invalid", None)
            uow.auth.reset_failures()
            if self._hasher.needs_rehash(current.password_hash):
                uow.auth.replace_hash(self._hasher.hash(password))
            uow.auth.delete_dead_sessions(now)
            session_token, csrf_token = self._token(), self._token()
            uow.auth.add_session(_digest(session_token), _digest(csrf_token), now)
            event = Event(EventType.OWNER_LOGGED_IN, OWNER_ID, OWNER_ACTOR, {})
            append_events(uow.conn, [event], now, self._new_id)
            return LoggedIn(session_token, csrf_token, now + ABSOLUTE_LIMIT)

    # --- sessions -------------------------------------------------------------------------

    def authenticate(self, session_token: str) -> Session | None:
        """The live session for this cookie value, or `None`. A dead one is removed."""
        if not session_token:
            return None
        id_hash = _digest(session_token)
        now = self._clock()
        with self._engine.connect() as conn:
            row = AuthRepository(conn).get_session(id_hash)
        if row is None:
            return None
        if not session_live(now, row.created_at, row.last_seen_at):
            with UnitOfWork(self._engine) as uow:
                uow.auth.delete_session(id_hash)
            return None
        last_seen = row.last_seen_at
        if should_touch(now, row.last_seen_at):
            with UnitOfWork(self._engine) as uow:
                uow.auth.touch_session(id_hash, now)
            last_seen = now
        return Session(id_hash, row.csrf_hash, row.created_at, last_seen)

    def csrf_ok(self, session: Session, csrf_token: str) -> bool:
        return hmac.compare_digest(_digest(csrf_token), session.csrf_hash)

    def rotate_csrf(self, session: Session) -> str:
        """Replace the session's CSRF token; the old one stops working."""
        csrf_token = self._token()
        with UnitOfWork(self._engine) as uow:
            uow.auth.set_csrf_hash(session.id_hash, _digest(csrf_token))
        return csrf_token

    def logout(self, session: Session) -> None:
        now = self._clock()
        with UnitOfWork(self._engine) as uow:
            if uow.auth.delete_session(session.id_hash):
                event = Event(EventType.OWNER_LOGGED_OUT, OWNER_ID, OWNER_ACTOR, {})
                self._record(uow, now, event)

    def _record(self, uow: UnitOfWork, now: datetime, event: Event) -> Done:
        append_events(uow.conn, [event], now, self._new_id)
        return Done((event,))
