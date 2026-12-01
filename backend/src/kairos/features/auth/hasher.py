"""Password hashing with argon2id. A thin wrapper so the use case never sees the library."""

import secrets

from argon2 import (
    DEFAULT_MEMORY_COST,
    DEFAULT_PARALLELISM,
    DEFAULT_TIME_COST,
)
from argon2 import PasswordHasher as _Argon2
from argon2.exceptions import InvalidHashError, VerificationError, VerifyMismatchError


class PasswordHasher:
    """argon2id with the library's defaults (RFC 9106 low-memory profile) unless told otherwise.

    The parameters are only overridden by tests, which use a cheap setting.
    """

    def __init__(
        self,
        *,
        time_cost: int | None = None,
        memory_cost: int | None = None,
        parallelism: int | None = None,
    ) -> None:
        self._argon2 = _Argon2(
            time_cost=time_cost if time_cost is not None else DEFAULT_TIME_COST,
            memory_cost=memory_cost if memory_cost is not None else DEFAULT_MEMORY_COST,
            parallelism=parallelism if parallelism is not None else DEFAULT_PARALLELISM,
        )
        # Made now so that the first attempt with no owner costs the same as any other.
        self._dummy = self._argon2.hash(secrets.token_urlsafe(16))

    def hash(self, password: str) -> str:
        return self._argon2.hash(password)

    def verify(self, stored: str, password: str) -> bool:
        """True when `password` matches `stored`; a wrong password never raises."""
        return self._matches(stored, password)

    def _matches(self, stored: str, password: str) -> bool:
        try:
            return self._argon2.verify(stored, password)
        except (VerifyMismatchError, InvalidHashError, VerificationError):
            return False

    def needs_rehash(self, stored: str) -> bool:
        return self._argon2.check_needs_rehash(stored)

    def dummy_verify(self) -> None:
        """Do the work of one verification, so "no owner" costs as much as "wrong password"."""
        self._matches(self._dummy, secrets.token_urlsafe(16))
