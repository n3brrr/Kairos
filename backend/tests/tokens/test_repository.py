from dataclasses import fields
from datetime import timedelta

from kairos.features.tokens.repository import TokenRepository

from .conftest import NOW, make_token


def test_a_token_round_trips_with_timezone_aware_datetimes(repo: TokenRepository):
    repo.add(make_token(via="reviewer"), "hash-1")
    stored = repo.get("tok_0001")
    assert stored == make_token(via="reviewer")
    assert stored is not None and stored.created_at.tzinfo is not None


def test_a_token_is_found_by_its_hash_and_an_unknown_hash_finds_nothing(repo: TokenRepository):
    repo.add(make_token(), "hash-1")
    assert repo.get_by_hash("hash-1") == make_token()
    assert repo.get_by_hash("nope") is None
    assert repo.get("nope") is None


def test_the_stored_object_carries_no_hash(repo: TokenRepository):
    repo.add(make_token(), "hash-1")
    names = {f.name for f in fields(make_token())}
    assert not any("hash" in name or "secret" in name for name in names)
    assert all("hash-1" not in repr(t) for t in repo.list_all())


def test_active_exists_looks_at_the_agent_and_the_subagent_and_ignores_revoked(
    repo: TokenRepository,
):
    repo.add(make_token(via="reviewer"), "hash-1")
    assert repo.active_exists("a1", "reviewer")
    assert not repo.active_exists("a1", None)
    assert not repo.active_exists("o1", "reviewer")
    repo.revoke("tok_0001", NOW + timedelta(hours=1))
    assert not repo.active_exists("a1", "reviewer")


def test_revoke_and_touch_record_their_times(repo: TokenRepository):
    repo.add(make_token(), "hash-1")
    repo.touch("tok_0001", NOW + timedelta(minutes=5))
    repo.revoke("tok_0001", NOW + timedelta(minutes=10))
    stored = repo.get("tok_0001")
    assert stored is not None
    assert stored.last_used_at == NOW + timedelta(minutes=5)
    assert stored.revoked_at == NOW + timedelta(minutes=10)


def test_the_list_is_in_the_order_the_tokens_were_made(repo: TokenRepository):
    repo.add(make_token("tok_0002", "o1"), "hash-2")
    repo.add(make_token("tok_0001", "a1"), "hash-1")
    assert [t.id for t in repo.list_all()] == ["tok_0002", "tok_0001"]
