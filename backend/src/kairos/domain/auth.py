"""The owner's authentication rules: when a login locks, when a session dies, what a password is.

Pure functions over times and counters, so the rules live in `domain/` and are tested without a
database or a clock (design §9, slice 3 design §5.3). Hashing and storage are the use case's job.
"""

import math
from datetime import datetime, timedelta

from kairos.domain.decision import Rejected, RejectionCode
from kairos.domain.model import is_blank

LOCK_AFTER = 5
"""Failed logins in a row before the account locks."""
MIN_PASSWORD_LENGTH = 12
MAX_PASSWORD_LENGTH = 1024
IDLE_LIMIT = timedelta(hours=12)
ABSOLUTE_LIMIT = timedelta(days=7)
MAX_LOCK = timedelta(minutes=15)
_TOUCH_EVERY = timedelta(seconds=60)


def lock_for(failures: int) -> timedelta | None:
    """The lock after `failures` failures in a row: 1, 2, 4, 8, then 15 minutes."""
    if failures < LOCK_AFTER:
        return None
    steps = min(failures - LOCK_AFTER, 4)  # 2**4 minutes already exceeds the cap; no overflow
    return min(timedelta(minutes=2**steps), MAX_LOCK)


def after_failure(now: datetime, failed_attempts: int) -> tuple[int, datetime | None]:
    """The new failure counter and the new `locked_until` once one more login has failed."""
    failures = failed_attempts + 1
    lock = lock_for(failures)
    return failures, (now + lock if lock is not None else None)


def retry_after(now: datetime, locked_until: datetime | None) -> int | None:
    """Whole seconds (at least one) until the lock ends, or `None` when the account is open."""
    if locked_until is None or now >= locked_until:
        return None
    return max(1, math.ceil((locked_until - now).total_seconds()))


def session_live(now: datetime, created_at: datetime, last_seen_at: datetime) -> bool:
    """A session lives while it was used within 12 hours and was created within 7 days."""
    return now - last_seen_at < IDLE_LIMIT and now - created_at < ABSOLUTE_LIMIT


def should_touch(now: datetime, last_seen_at: datetime) -> bool:
    """Refresh `last_seen_at` at most once a minute, so a read stays a read."""
    return now - last_seen_at >= _TOUCH_EVERY


def check_new_password(password: str) -> Rejected | None:
    if is_blank(password) or not MIN_PASSWORD_LENGTH <= len(password) <= MAX_PASSWORD_LENGTH:
        return Rejected(
            RejectionCode.WEAK_PASSWORD,
            f"A password needs at least {MIN_PASSWORD_LENGTH} characters, at most "
            f"{MAX_PASSWORD_LENGTH}.",
        )
    return None
