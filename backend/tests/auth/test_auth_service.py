import threading
from collections.abc import Callable
from datetime import timedelta
from itertools import count

import pytest
from sqlalchemy import Engine, text

from kairos.domain.decision import Rejected, RejectionCode
from kairos.domain.events import EventType
from kairos.features.auth.hasher import PasswordHasher
from kairos.features.auth.service import AuthService, Done, LoggedIn, LoginRefused
from kairos.features.history.log import EventRecord, list_events
from kairos.features.history.verify import verify_chain

from .conftest import PASSWORD, START, FakeClock

WRONG = "definitely not the password"
NEW_PASSWORD = "another long password"


def _events(engine: Engine) -> list[EventRecord]:
    with engine.connect() as conn:
        return list_events(conn, limit=10_000)


def _types(engine: Engine) -> list[EventType]:
    return [e.type for e in _events(engine)]


def _snapshot(engine: Engine) -> dict[str, list[tuple[object, ...]]]:
    with engine.connect() as conn:
        return {
            name: [tuple(r) for r in conn.execute(text(f"SELECT * FROM {name}"))]
            for name in ("owner", "sessions", "events")
        }


def _code(result: object) -> RejectionCode:
    assert isinstance(result, Rejected), result
    return result.code


def _login(service: AuthService, password: str = PASSWORD) -> LoggedIn:
    result = service.login(password)
    assert isinstance(result, LoggedIn), result
    return result


def _chain_ok(engine: Engine) -> bool:
    with engine.connect() as conn:
        return verify_chain(conn).ok


@pytest.fixture
def owned(service: AuthService) -> AuthService:
    assert isinstance(service.create_owner(PASSWORD), Done)
    return service


# --- the account --------------------------------------------------------------------------


def test_the_owner_is_created_once_with_a_strong_enough_password(
    service: AuthService, migrated_engine: Engine
):
    assert _code(service.create_owner("short")) is RejectionCode.WEAK_PASSWORD
    assert _snapshot(migrated_engine)["owner"] == []
    assert isinstance(service.create_owner(PASSWORD), Done)
    assert _code(service.create_owner(PASSWORD + "2")) is RejectionCode.ALREADY_EXISTS
    assert _types(migrated_engine) == [EventType.OWNER_CREATED]
    assert _chain_ok(migrated_engine)


def test_the_database_never_holds_the_password_or_a_raw_token(
    owned: AuthService, migrated_engine: Engine
):
    logged = _login(owned)
    dump = repr(_snapshot(migrated_engine))
    for secret in (PASSWORD, logged.session_token, logged.csrf_token):
        assert secret not in dump
    assert "$argon2id$" in dump


def test_every_auth_event_leaves_secrets_out(owned: AuthService, migrated_engine: Engine):
    logged = _login(owned)
    owned.login(WRONG)
    owned.set_password(NEW_PASSWORD)
    dump = repr([(e.payload, e.reason) for e in _events(migrated_engine)])
    for secret in (PASSWORD, WRONG, NEW_PASSWORD, logged.session_token, logged.csrf_token):
        assert secret not in dump


# --- logging in ---------------------------------------------------------------------------


def test_a_wrong_password_and_a_missing_owner_both_answer_invalid_after_one_hash(
    service: AuthService, cheap_hasher: PasswordHasher, monkeypatch: pytest.MonkeyPatch
):
    calls: list[str] = []
    real_verify, real_dummy = cheap_hasher.verify, cheap_hasher.dummy_verify

    def verify(stored: str, password: str) -> bool:
        calls.append("verify")
        return real_verify(stored, password)

    def dummy() -> None:
        calls.append("dummy")
        real_dummy()

    monkeypatch.setattr(cheap_hasher, "verify", verify)
    monkeypatch.setattr(cheap_hasher, "dummy_verify", dummy)

    assert service.login(PASSWORD) == LoginRefused("invalid", None)
    service.create_owner(PASSWORD)
    assert service.login(WRONG) == LoginRefused("invalid", None)
    assert calls == ["dummy", "verify"]  # one hash of work each, and the same answer


def test_a_login_creates_a_fresh_session_each_time(owned: AuthService):
    first, second = _login(owned), _login(owned)
    assert first.session_token != second.session_token
    assert first.csrf_token != second.csrf_token
    assert owned.authenticate(first.session_token) is not None
    assert owned.authenticate(second.session_token) is not None
    assert first.expires_at == START + timedelta(days=7)


def test_a_successful_login_logs_in_and_resets_the_failures(
    owned: AuthService, migrated_engine: Engine
):
    owned.login(WRONG)
    owned.login(WRONG)
    _login(owned)
    with migrated_engine.connect() as conn:
        failed = conn.execute(text("SELECT failed_attempts FROM owner")).scalar_one()
    assert failed == 0
    assert _types(migrated_engine)[-1] is EventType.OWNER_LOGGED_IN


# --- attempt limiting (Review Focus 2) ----------------------------------------------------


def _fail_times(service: AuthService, times: int) -> None:
    for _ in range(times):
        assert isinstance(service.login(WRONG), LoginRefused)


@pytest.mark.parametrize(
    ("failures", "minutes"), [(5, 1), (6, 2), (7, 4), (8, 8), (9, 15), (11, 15)]
)
def test_the_lock_follows_the_schedule(
    owned: AuthService, clock: FakeClock, failures: int, minutes: int
):
    for _ in range(failures):
        clock.advance(hours=1)  # wait out any previous lock, so each one is a fresh failure
        owned.login(WRONG)
    assert owned.login(PASSWORD) == LoginRefused("locked", minutes * 60)
    clock.advance(minutes=minutes, seconds=-1)
    assert isinstance(owned.login(PASSWORD), LoginRefused)
    clock.advance(seconds=1)  # the lock ends exactly at `locked_until`
    assert isinstance(owned.login(PASSWORD), LoggedIn)


def test_a_correct_password_during_the_lock_is_refused_and_writes_nothing(
    owned: AuthService,
    migrated_engine: Engine,
    cheap_hasher: PasswordHasher,
    monkeypatch: pytest.MonkeyPatch,
):
    _fail_times(owned, 5)
    before = _snapshot(migrated_engine)

    def refuse(*_args: object) -> bool:
        pytest.fail("the password was checked while locked")

    monkeypatch.setattr(cheap_hasher, "verify", refuse)
    result = owned.login(PASSWORD)
    assert isinstance(result, LoginRefused) and result.kind == "locked"
    assert _snapshot(migrated_engine) == before
    assert EventType.OWNER_LOGGED_IN not in _types(migrated_engine)


def test_the_lock_writes_one_event_and_survives_a_restart(
    owned: AuthService,
    migrated_engine: Engine,
    make_service: Callable[[Engine], AuthService],
):
    _fail_times(owned, 5)
    locks = [e for e in _events(migrated_engine) if e.type is EventType.LOGIN_LOCKED]
    assert len(locks) == 1 and locks[0].actor_id == "auth"
    restarted = make_service(migrated_engine)  # a new service, as after a container restart
    assert isinstance(restarted.login(PASSWORD), LoginRefused)


class _BarrierHasher(PasswordHasher):
    """Makes two logins overlap: each waits for the other after reading and before writing."""

    def __init__(self, barrier: threading.Barrier) -> None:
        super().__init__(time_cost=1, memory_cost=8, parallelism=1)
        self._barrier = barrier

    def verify(self, stored: str, password: str) -> bool:
        self._barrier.wait(timeout=10)
        return super().verify(stored, password)


def test_two_failures_that_overlap_are_both_counted(
    owned: AuthService, migrated_engine: Engine, clock: FakeClock
):
    barrier = threading.Barrier(2)
    ids = count(100)
    racing = AuthService(
        migrated_engine, clock, lambda: f"race-{next(ids)}", _BarrierHasher(barrier)
    )
    threads = [threading.Thread(target=lambda: racing.login(WRONG)) for _ in range(2)]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join(timeout=20)
    with migrated_engine.connect() as conn:
        assert conn.execute(text("SELECT failed_attempts FROM owner")).scalar_one() == 2


class _LocksWhileVerifying(PasswordHasher):
    """Between the first read and the write, five other attempts lock the account."""

    def __init__(self, other: AuthService) -> None:
        super().__init__(time_cost=1, memory_cost=8, parallelism=1)
        self._other = other
        self.armed = False

    def verify(self, stored: str, password: str) -> bool:
        if self.armed:
            self.armed = False
            for _ in range(5):
                self._other.login(WRONG)
        return super().verify(stored, password)


def test_a_correct_password_that_arrives_just_as_the_account_locks_is_refused(
    owned: AuthService,
    migrated_engine: Engine,
    clock: FakeClock,
    make_service: Callable[[Engine], AuthService],
):
    sneaky = _LocksWhileVerifying(owned)
    ids = count(200)
    racing = AuthService(migrated_engine, clock, lambda: f"late-{next(ids)}", sneaky)
    sneaky.armed = True
    result = racing.login(PASSWORD)
    assert isinstance(result, LoginRefused) and result.kind == "locked"
    assert _snapshot(migrated_engine)["sessions"] == []
    assert EventType.OWNER_LOGGED_IN not in _types(migrated_engine)


# --- sessions (Review Focus 3) ------------------------------------------------------------


def test_an_idle_session_dies_and_its_row_is_removed(
    owned: AuthService, clock: FakeClock, migrated_engine: Engine
):
    logged = _login(owned)
    clock.advance(hours=11, minutes=59)
    assert owned.authenticate(logged.session_token) is not None  # using it renews the idle time
    clock.advance(hours=12, minutes=1)
    assert owned.authenticate(logged.session_token) is None
    assert _snapshot(migrated_engine)["sessions"] == []


def test_an_active_session_still_dies_after_seven_days(owned: AuthService, clock: FakeClock):
    logged = _login(owned)
    for _ in range(15):  # 165 hours of steady use: never idle for 12 hours
        clock.advance(hours=11)
        assert owned.authenticate(logged.session_token) is not None
    clock.advance(hours=11)  # 176 hours: past the seven-day limit
    assert owned.authenticate(logged.session_token) is None


def test_an_unknown_token_is_not_a_session(owned: AuthService):
    assert owned.authenticate("not-a-token") is None
    assert owned.authenticate("") is None


def test_last_seen_is_refreshed_at_most_once_a_minute(
    owned: AuthService, clock: FakeClock, migrated_engine: Engine
):
    logged = _login(owned)

    def last_seen() -> str:
        with migrated_engine.connect() as conn:
            return conn.execute(text("SELECT last_seen_at FROM sessions")).scalar_one()

    start = last_seen()
    clock.advance(seconds=59)
    owned.authenticate(logged.session_token)
    assert last_seen() == start
    clock.advance(seconds=1)
    owned.authenticate(logged.session_token)
    assert last_seen() != start


def test_logout_and_a_new_password_end_sessions(owned: AuthService, migrated_engine: Engine):
    one, two = _login(owned), _login(owned)
    session = owned.authenticate(one.session_token)
    assert session is not None
    owned.logout(session)
    assert owned.authenticate(one.session_token) is None
    assert owned.authenticate(two.session_token) is not None
    assert isinstance(owned.set_password(NEW_PASSWORD), Done)
    assert owned.authenticate(two.session_token) is None
    assert _snapshot(migrated_engine)["sessions"] == []
    assert EventType.OWNER_LOGGED_OUT in _types(migrated_engine)
    assert EventType.OWNER_PASSWORD_CHANGED in _types(migrated_engine)
    assert isinstance(owned.login(PASSWORD), LoginRefused)
    assert isinstance(owned.login(NEW_PASSWORD), LoggedIn)


def test_a_new_password_needs_an_owner_and_a_strong_password(service: AuthService):
    assert _code(service.set_password(NEW_PASSWORD)) is RejectionCode.NOT_FOUND
    service.create_owner(PASSWORD)
    assert _code(service.set_password("short")) is RejectionCode.WEAK_PASSWORD


def test_setting_a_password_clears_a_lock(owned: AuthService):
    _fail_times(owned, 5)
    assert isinstance(owned.login(PASSWORD), LoginRefused)
    owned.set_password(NEW_PASSWORD)
    assert isinstance(owned.login(NEW_PASSWORD), LoggedIn)


# --- csrf ---------------------------------------------------------------------------------


def test_the_csrf_token_belongs_to_its_session_and_is_stable(owned: AuthService):
    one, two = _login(owned), _login(owned)
    session_one = owned.authenticate(one.session_token)
    assert session_one is not None
    assert owned.csrf_ok(session_one, one.csrf_token)
    assert not owned.csrf_ok(session_one, two.csrf_token)
    assert not owned.csrf_ok(session_one, "")
    again = owned.authenticate(one.session_token)  # a reload, or a second tab
    assert again is not None and again.csrf_token == one.csrf_token
    assert owned.csrf_ok(again, one.csrf_token)


def test_the_csrf_token_is_not_the_session_token_nor_stored(
    owned: AuthService, migrated_engine: Engine
):
    logged = _login(owned)
    assert logged.csrf_token != logged.session_token
    assert logged.csrf_token not in repr(_snapshot(migrated_engine))


def test_a_session_does_not_print_its_tokens(owned: AuthService):
    logged = _login(owned)
    session = owned.authenticate(logged.session_token)
    assert session is not None
    for shown in (repr(logged), repr(session)):
        assert logged.session_token not in shown and logged.csrf_token not in shown


def test_the_chain_stays_valid_through_all_of_it(owned: AuthService, migrated_engine: Engine):
    _login(owned)
    owned.login(WRONG)
    owned.set_password(NEW_PASSWORD)
    assert _chain_ok(migrated_engine)


def test_a_hash_made_with_older_parameters_is_replaced_at_the_next_login(
    owned: AuthService, migrated_engine: Engine, clock: FakeClock
):
    def stored() -> str:
        with migrated_engine.connect() as conn:
            return conn.execute(text("SELECT password_hash FROM owner")).scalar_one()

    before = stored()
    ids = count(1)
    stronger = AuthService(
        migrated_engine,
        clock,
        lambda: f"other-{next(ids)}",
        PasswordHasher(time_cost=2, memory_cost=8, parallelism=1),
    )
    assert isinstance(stronger.login(PASSWORD), LoggedIn)
    after = stored()
    assert after != before and "t=2" in after
    assert isinstance(stronger.login(PASSWORD), LoggedIn)


def test_a_login_sweeps_the_sessions_that_have_died(
    owned: AuthService, clock: FakeClock, migrated_engine: Engine
):
    _login(owned)
    clock.advance(days=8)  # the first session is dead but nobody used it, so nothing removed it
    assert len(_snapshot(migrated_engine)["sessions"]) == 1
    _login(owned)
    assert len(_snapshot(migrated_engine)["sessions"]) == 1  # only the new one is left


def test_the_first_attempt_with_no_owner_does_no_extra_hashing(
    service: AuthService, cheap_hasher: PasswordHasher, monkeypatch: pytest.MonkeyPatch
):
    hashed: list[str] = []
    real_hash = cheap_hasher.hash

    def spy(password: str) -> str:
        hashed.append(password)
        return real_hash(password)

    monkeypatch.setattr(cheap_hasher, "hash", spy)
    service.login(PASSWORD)
    assert hashed == []  # the dummy hash was made when the hasher was built
