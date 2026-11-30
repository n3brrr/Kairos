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


def test_two_failures_at_the_same_moment_both_count(owned: AuthService, migrated_engine: Engine):
    barrier = threading.Barrier(2)

    def attempt() -> None:
        barrier.wait()
        owned.login(WRONG)

    threads = [threading.Thread(target=attempt) for _ in range(2)]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join()
    with migrated_engine.connect() as conn:
        assert conn.execute(text("SELECT failed_attempts FROM owner")).scalar_one() == 2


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


def test_the_csrf_token_matches_only_its_session_and_rotates(owned: AuthService):
    one, two = _login(owned), _login(owned)
    session_one = owned.authenticate(one.session_token)
    assert session_one is not None
    assert owned.csrf_ok(session_one, one.csrf_token)
    assert not owned.csrf_ok(session_one, two.csrf_token)
    assert not owned.csrf_ok(session_one, "")
    fresh = owned.rotate_csrf(session_one)
    again = owned.authenticate(one.session_token)
    assert again is not None
    assert owned.csrf_ok(again, fresh)
    assert not owned.csrf_ok(again, one.csrf_token)  # the old one stopped working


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
