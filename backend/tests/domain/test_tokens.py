import secrets
from datetime import UTC, datetime, timedelta

import pytest
from hypothesis import given
from hypothesis import strategies as st

from kairos.domain.actor import Actor, ActorKind, AgentProfile
from kairos.domain.decision import Rejected, RejectionCode
from kairos.domain.events import Event, EventType
from kairos.domain.model import is_identifier
from kairos.domain.tokens import (
    AgentToken,
    actor_for,
    decide_issue_token,
    decide_revoke_token,
    should_touch,
    well_formed,
)

NOW = datetime(2026, 12, 1, 12, 0, tzinfo=UTC)
OWNER = Actor(ActorKind.OWNER, "owner")
PROFILE = AgentProfile("a1", ActorKind.AGENT, frozenset({"bug"}), frozenset({"p1"}))
TOKEN = AgentToken("tok_0123456789abcdef", "a1", None, NOW, None, None)


def _secret(length: int = 43) -> str:
    return "kai_" + "A" * length


# --- the shape of a token --------------------------------------------------------------------


def test_a_generated_secret_is_well_formed():
    for _ in range(50):
        assert well_formed("kai_" + secrets.token_urlsafe(32))


@pytest.mark.parametrize(
    "value",
    [
        "",
        "kai_",
        _secret(42),
        _secret(44),
        "tok_" + "A" * 43,
        "KAI_" + "A" * 43,
        " " + _secret(),
        _secret() + " ",
        _secret() + "\n",
        "kai_" + "A" * 42 + "=",
        "kai_" + "A" * 42 + "+",
        "kai_" + "A" * 42 + "/",
        "kai_" + "é" * 43,
        "x" * 10_000,
    ],
)
def test_anything_else_is_not_a_token(value: str):
    assert not well_formed(value)


# --- identifiers (moved to the domain) -------------------------------------------------------


@pytest.mark.parametrize("value", ["a", "KAI-12", "a.b", "v1:2", "reviewer", "a" * 128])
def test_a_plain_identifier(value: str):
    assert is_identifier(value)


@pytest.mark.parametrize("value", ["", ".", "..", "a/b", "a b", "a\n", "-x", "a" * 129, "café"])
def test_not_an_identifier(value: str):
    assert not is_identifier(value)


# --- issuing ---------------------------------------------------------------------------------


def test_the_owner_issues_a_token_and_the_event_names_no_secret():
    result = decide_issue_token(OWNER, "tok_x", PROFILE, "reviewer", False)
    assert isinstance(result, Event)
    assert result.type is EventType.TOKEN_ISSUED
    assert result.entity_id == "tok_x" and result.actor == OWNER
    assert dict(result.payload) == {"agent_id": "a1", "via": "reviewer"}


@pytest.mark.parametrize(
    "actor",
    [
        Actor(ActorKind.AGENT, "a1"),
        Actor(ActorKind.ORCHESTRATOR, "o1"),
        Actor(ActorKind.ORCHESTRATOR, "o1", via="reviewer"),
        Actor(ActorKind.SYSTEM, "system"),
    ],
)
def test_nobody_but_the_owner_issues_or_revokes(actor: Actor):
    issued = decide_issue_token(actor, "tok_x", PROFILE, None, False)
    revoked = decide_revoke_token(actor, TOKEN)
    for result in (issued, revoked):
        assert isinstance(result, Rejected) and result.code is RejectionCode.NOT_PERMITTED


def test_issue_refusals():
    missing = decide_issue_token(OWNER, "tok_x", None, None, False)
    taken = decide_issue_token(OWNER, "tok_x", PROFILE, None, True)
    assert isinstance(missing, Rejected) and missing.code is RejectionCode.NOT_FOUND
    assert isinstance(taken, Rejected) and taken.code is RejectionCode.ALREADY_EXISTS
    for bad_via in ("", "a b", "a/b", "x" * 129):
        bad = decide_issue_token(OWNER, "tok_x", PROFILE, bad_via, False)
        assert isinstance(bad, Rejected) and bad.code is RejectionCode.FIELD_NOT_ALLOWED


# --- revoking --------------------------------------------------------------------------------


def test_the_owner_revokes_a_live_token():
    result = decide_revoke_token(OWNER, TOKEN)
    assert isinstance(result, Event) and result.type is EventType.TOKEN_REVOKED
    assert result.entity_id == TOKEN.id
    assert dict(result.payload) == {"agent_id": "a1", "via": None}


def test_revoke_refusals():
    unknown = decide_revoke_token(OWNER, None)
    again = decide_revoke_token(OWNER, AgentToken(TOKEN.id, "a1", None, NOW, None, NOW))
    assert isinstance(unknown, Rejected) and unknown.code is RejectionCode.NOT_FOUND
    assert isinstance(again, Rejected) and again.code is RejectionCode.WRONG_STATUS


# --- last use --------------------------------------------------------------------------------


def test_last_used_is_refreshed_at_most_once_a_minute():
    assert should_touch(NOW, None)
    assert not should_touch(NOW, NOW - timedelta(seconds=59))
    assert should_touch(NOW, NOW - timedelta(seconds=60))


# --- who a token speaks for ------------------------------------------------------------------

_ids = st.text(alphabet="abcdefghij0123456789", min_size=1, max_size=8)


@given(
    kind=st.sampled_from([ActorKind.AGENT, ActorKind.ORCHESTRATOR]),
    agent_id=_ids,
    via=st.none() | _ids,
)
def test_an_actor_takes_kind_and_id_from_the_profile_and_via_from_the_token(
    kind: ActorKind, agent_id: str, via: str | None
):
    profile = AgentProfile(agent_id, kind, frozenset({"bug"}), frozenset({"p1"}))
    token = AgentToken("tok_x", agent_id, via, NOW, None, None)
    assert actor_for(profile, token) == Actor(kind, agent_id, via)


def test_a_token_of_another_profile_is_a_programming_error():
    with pytest.raises(ValueError, match="another profile"):
        actor_for(PROFILE, AgentToken("tok_x", "someone-else", None, NOW, None, None))
