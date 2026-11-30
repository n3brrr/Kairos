from datetime import UTC, datetime, timedelta

import pytest
from hypothesis import given
from hypothesis import strategies as st

from kairos.domain.auth import (
    ABSOLUTE_LIMIT,
    IDLE_LIMIT,
    LOCK_AFTER,
    MAX_LOCK,
    MAX_PASSWORD_LENGTH,
    MIN_PASSWORD_LENGTH,
    after_failure,
    check_new_password,
    lock_for,
    retry_after,
    session_live,
    should_touch,
)
from kairos.domain.decision import Rejected, RejectionCode

NOW = datetime(2026, 11, 30, 12, 0, tzinfo=UTC)
MINUTE = timedelta(minutes=1)


def test_the_constants_are_the_designed_ones():
    assert (LOCK_AFTER, MIN_PASSWORD_LENGTH, MAX_PASSWORD_LENGTH) == (5, 12, 1024)
    assert (
        timedelta(hours=12),
        timedelta(days=7),
        timedelta(minutes=15),
    ) == (IDLE_LIMIT, ABSOLUTE_LIMIT, MAX_LOCK)


@pytest.mark.parametrize(
    ("failures", "minutes"),
    [(0, None), (1, None), (4, None), (5, 1), (6, 2), (7, 4), (8, 8), (9, 15), (10, 15), (12, 15)],
)
def test_the_lock_doubles_from_one_minute_and_stops_at_fifteen(failures: int, minutes: int | None):
    expected = None if minutes is None else timedelta(minutes=minutes)
    assert lock_for(failures) == expected


@given(st.integers(min_value=0, max_value=200))
def test_the_lock_never_shrinks_as_failures_grow_and_never_exceeds_the_cap(failures: int):
    now, later = lock_for(failures), lock_for(failures + 1)
    assert later is None or later <= MAX_LOCK
    if now is not None:
        assert later is not None and later >= now


def test_a_failure_bumps_the_counter_and_locks_from_the_fifth():
    assert after_failure(NOW, 0) == (1, None)
    assert after_failure(NOW, 3) == (4, None)
    assert after_failure(NOW, 4) == (5, NOW + MINUTE)
    assert after_failure(NOW, 5) == (6, NOW + 2 * MINUTE)
    assert after_failure(NOW, 20) == (21, NOW + MAX_LOCK)


def test_retry_after_counts_whole_seconds_and_ends_exactly_at_the_deadline():
    until = NOW + timedelta(seconds=90)
    assert retry_after(NOW, until) == 90
    assert retry_after(NOW + timedelta(seconds=89, milliseconds=500), until) == 1  # never 0
    assert retry_after(until, until) is None
    assert retry_after(until + timedelta(seconds=1), until) is None
    assert retry_after(NOW, None) is None


@pytest.mark.parametrize(
    ("idle", "age", "live"),
    [
        (timedelta(hours=11, minutes=59), timedelta(hours=12), True),
        (timedelta(hours=12), timedelta(hours=13), False),
        (timedelta(hours=12, minutes=1), timedelta(hours=13), False),
        (timedelta(minutes=1), timedelta(days=6, hours=23), True),
        (timedelta(minutes=1), timedelta(days=7), False),  # an active user still dies at day 7
        (timedelta(minutes=1), timedelta(days=7, hours=1), False),
    ],
)
def test_a_session_lives_within_both_the_idle_and_the_absolute_limit(
    idle: timedelta, age: timedelta, live: bool
):
    assert session_live(NOW, NOW - age, NOW - idle) is live


@pytest.mark.parametrize(("seconds", "touch"), [(0, False), (59, False), (60, True), (3600, True)])
def test_the_last_seen_time_is_refreshed_at_most_once_a_minute(seconds: int, touch: bool):
    assert should_touch(NOW, NOW - timedelta(seconds=seconds)) is touch


@pytest.mark.parametrize("password", ["", "short", "a" * 11, " " * 20, "\t\n" * 10])
def test_a_weak_password_is_refused(password: str):
    result = check_new_password(password)
    assert isinstance(result, Rejected) and result.code is RejectionCode.WEAK_PASSWORD


@pytest.mark.parametrize(
    "password", ["a" * 12, "correct horse battery", "ñandú-ñandú-1", "x" * 500, "y" * 1024]
)
def test_a_long_enough_password_is_accepted(password: str):
    assert check_new_password(password) is None
