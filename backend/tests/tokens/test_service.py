import logging
import sqlite3
import threading
from itertools import count

import pytest
from sqlalchemy import Engine, event, text

from kairos.domain.actor import Actor, ActorKind
from kairos.domain.decision import Rejected, RejectionCode
from kairos.domain.tokens import well_formed
from kairos.features.tokens.repository import TokenRepository
from kairos.features.tokens.service import Issued, TokenService, default_secret

from .conftest import FakeClock

OWNER = Actor(ActorKind.OWNER, "owner")


def _issue(service: TokenService, agent_id: str = "a1", via: str | None = None) -> Issued:
    result = service.issue(OWNER, agent_id, via)
    assert isinstance(result, Issued), result
    return result


def _events(engine: Engine) -> list[tuple[str, str, str]]:
    with engine.connect() as conn:
        rows = conn.execute(text("SELECT type, entity_id, payload FROM events ORDER BY seq"))
        return [(r[0], r[1], str(r[2])) for r in rows]


def _database_file(engine: Engine) -> str:
    assert engine.url.database is not None
    return engine.url.database


def test_a_default_secret_is_a_fresh_well_formed_token():
    first, second = default_secret(), default_secret()
    assert well_formed(first) and well_formed(second) and first != second


def test_an_issued_token_authenticates_as_the_agent_it_was_issued_for(service: TokenService):
    issued = _issue(service)
    assert service.authenticate(issued.secret) == Actor(ActorKind.AGENT, "a1")


def test_an_orchestrator_token_is_an_orchestrator_and_a_via_token_carries_the_via(
    service: TokenService,
):
    session = _issue(service, "o1")
    subagent = _issue(service, "o1", "reviewer")
    assert service.authenticate(session.secret) == Actor(ActorKind.ORCHESTRATOR, "o1")
    assert service.authenticate(subagent.secret) == Actor(ActorKind.ORCHESTRATOR, "o1", "reviewer")


def test_issuing_records_one_event_that_names_the_handle_and_never_the_secret(
    service: TokenService, seeded: Engine
):
    issued = _issue(service, via="helper")
    recorded = _events(seeded)
    assert len(recorded) == 1
    kind, entity, payload = recorded[0]
    assert (kind, entity) == ("token_issued", issued.token_id)
    assert issued.token_id.startswith("tok_")
    assert issued.secret not in payload and "helper" in payload


def test_a_revoked_token_fails_on_the_very_next_request(service: TokenService, seeded: Engine):
    issued = _issue(service)
    assert service.authenticate(issued.secret) is not None
    revoked = service.revoke(OWNER, issued.token_id)
    assert not isinstance(revoked, Rejected) and revoked.revoked_at is not None
    assert service.authenticate(issued.secret) is None
    assert [e[0] for e in _events(seeded)] == ["token_issued", "token_revoked"]


def test_a_new_token_may_follow_a_revoked_one(service: TokenService):
    first = _issue(service)
    service.revoke(OWNER, first.token_id)
    second = _issue(service)
    assert service.authenticate(first.secret) is None
    assert service.authenticate(second.secret) is not None


def test_a_second_active_token_for_the_same_agent_and_via_is_refused(service: TokenService):
    _issue(service)
    again = service.issue(OWNER, "a1")
    assert isinstance(again, Rejected) and again.code is RejectionCode.ALREADY_EXISTS
    _issue(service, via="helper")  # another subagent is another token
    other = service.issue(OWNER, "a1", "helper")
    assert isinstance(other, Rejected) and other.code is RejectionCode.ALREADY_EXISTS


def test_the_kind_comes_from_the_stored_profile_not_from_the_token(
    service: TokenService, seeded: Engine
):
    issued = _issue(service)
    with sqlite3.connect(_database_file(seeded)) as raw:
        raw.execute("UPDATE agents SET kind = 'orchestrator' WHERE id = 'a1'")
    assert service.authenticate(issued.secret) == Actor(ActorKind.ORCHESTRATOR, "a1")


def test_a_token_whose_profile_is_gone_is_unusable(service: TokenService, seeded: Engine):
    issued = _issue(service)
    with sqlite3.connect(_database_file(seeded)) as raw:  # foreign keys are off on this connection
        raw.execute("DELETE FROM agents WHERE id = 'a1'")
    assert service.authenticate(issued.secret) is None


@pytest.mark.parametrize("garbage", ["", "kai_", "x" * 10_000, "Bearer abc", " kai_" + "0" * 43])
def test_garbage_is_refused_without_touching_the_database(
    service: TokenService, seeded: Engine, garbage: str
):
    statements: list[str] = []
    event.listen(seeded, "before_cursor_execute", lambda *args: statements.append(args[2]))
    assert service.authenticate(garbage) is None
    assert statements == []


def test_an_unknown_but_well_formed_secret_is_refused(service: TokenService):
    _issue(service)
    assert service.authenticate("kai_" + "9" * 43) is None


@pytest.mark.parametrize(
    "actor",
    [
        Actor(ActorKind.AGENT, "a1"),
        Actor(ActorKind.ORCHESTRATOR, "o1", "x"),
        Actor(ActorKind.SYSTEM, "s"),
    ],
)
def test_only_the_owner_issues_revokes_and_lists(
    service: TokenService, seeded: Engine, actor: Actor
):
    issued = _issue(service)
    before = _events(seeded)
    results = [
        service.issue(actor, "o1"),
        service.revoke(actor, issued.token_id),
        service.list_tokens(actor),
    ]
    for result in results:
        assert isinstance(result, Rejected) and result.code is RejectionCode.NOT_PERMITTED
    assert _events(seeded) == before
    assert service.authenticate(issued.secret) is not None


def test_a_refusal_writes_nothing(service: TokenService, seeded: Engine):
    before = _events(seeded)
    assert isinstance(service.issue(OWNER, "ghost"), Rejected)
    assert isinstance(service.issue(OWNER, "a1", "not a name"), Rejected)
    assert isinstance(service.revoke(OWNER, "tok_unknown"), Rejected)
    assert _events(seeded) == before
    with seeded.connect() as conn:
        assert conn.execute(text("SELECT count(*) FROM agent_tokens")).scalar_one() == 0


def test_last_used_moves_at_most_once_a_minute(
    service: TokenService, seeded: Engine, clock: FakeClock
):
    issued = _issue(service)

    def last_used() -> str | None:
        with seeded.connect() as conn:
            return conn.execute(text("SELECT last_used_at FROM agent_tokens")).scalar_one()

    assert last_used() is None
    service.authenticate(issued.secret)
    first = last_used()
    assert first is not None
    clock.advance(seconds=30)
    service.authenticate(issued.secret)
    assert last_used() == first
    clock.advance(seconds=31)
    service.authenticate(issued.secret)
    assert last_used() != first


def test_the_listing_shows_handles_and_never_a_secret_or_a_hash(service: TokenService):
    issued = _issue(service)
    listed = service.list_tokens(OWNER)
    assert not isinstance(listed, Rejected) and [t.id for t in listed] == [issued.token_id]
    assert issued.secret not in repr(listed) and issued.secret not in repr(issued)


def test_no_log_line_holds_a_secret(service: TokenService, caplog: pytest.LogCaptureFixture):
    caplog.set_level(logging.DEBUG)
    issued = _issue(service)
    service.authenticate(issued.secret)
    service.revoke(OWNER, issued.token_id)
    service.authenticate(issued.secret)
    assert issued.secret not in caplog.text


def test_the_database_holds_a_hash_and_not_the_secret(service: TokenService, seeded: Engine):
    issued = _issue(service)
    with sqlite3.connect(_database_file(seeded)) as raw:
        dump = "\n".join(raw.iterdump())
    assert issued.secret not in dump


def test_two_issues_that_overlap_leave_exactly_one_token(seeded: Engine, clock: FakeClock):
    barrier = threading.Barrier(2)
    ids = count(1)
    secrets_ = count(1)

    def new_secret() -> str:
        barrier.wait(timeout=10)  # both threads reach the transaction together; it serializes them
        return f"kai_{next(secrets_):043d}"

    racing = TokenService(seeded, clock, lambda: f"race{next(ids):030d}", new_secret)
    results: list[object] = []
    threads = [
        threading.Thread(target=lambda: results.append(racing.issue(OWNER, "a1"))) for _ in range(2)
    ]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join(timeout=20)
    assert sorted(type(r).__name__ for r in results) == ["Issued", "Rejected"]
    refused = next(r for r in results if isinstance(r, Rejected))
    assert refused.code is RejectionCode.ALREADY_EXISTS
    with seeded.connect() as conn:
        assert conn.execute(text("SELECT count(*) FROM agent_tokens")).scalar_one() == 1


def test_the_index_is_the_last_word_when_the_check_is_fooled(
    service: TokenService, monkeypatch: pytest.MonkeyPatch
):
    _issue(service)

    def never(_self: TokenRepository, _agent_id: str, _via: str | None) -> bool:
        return False

    monkeypatch.setattr(TokenRepository, "active_exists", never)
    result = service.issue(OWNER, "a1")
    assert isinstance(result, Rejected) and result.code is RejectionCode.ALREADY_EXISTS
