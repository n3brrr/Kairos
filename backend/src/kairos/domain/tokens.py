"""Agent tokens: their shape, who may issue and revoke them, and who a token speaks for.

Pure rules over values (design: slice 4 §5.2). Hashing and storage are the use case's job. The
secret itself never appears in an event: an event names the token by its public handle.
"""

import re
from dataclasses import dataclass
from datetime import datetime, timedelta

from kairos.domain.actor import Actor, ActorKind, AgentProfile, effective_kind
from kairos.domain.decision import Rejected, RejectionCode
from kairos.domain.events import Event, EventType
from kairos.domain.model import is_identifier

TOKEN_PREFIX = "kai_"
HANDLE_PREFIX = "tok_"
TOUCH_EVERY = timedelta(seconds=60)
_SECRET = re.compile(rf"{TOKEN_PREFIX}[A-Za-z0-9_-]{{43}}")  # 256 bits as URL-safe base64


@dataclass(frozen=True)
class AgentToken:
    """A stored token. `via` names the subagent it speaks for; `None` is the session's own."""

    id: str
    agent_id: str
    via: str | None
    created_at: datetime
    last_used_at: datetime | None
    revoked_at: datetime | None


def well_formed(token: str) -> bool:
    """Whether `token` has the shape of a secret, so garbage never reaches the database."""
    return _SECRET.fullmatch(token) is not None


def _owner_only(actor: Actor, what: str) -> Rejected | None:
    if effective_kind(actor) is not ActorKind.OWNER:
        return Rejected(RejectionCode.NOT_PERMITTED, f"Only the owner {what} tokens.")
    return None


def decide_issue_token(
    actor: Actor,
    token_id: str,
    profile: AgentProfile | None,
    via: str | None,
    active_exists: bool,
) -> Event | Rejected:
    """Issue a token for `profile` (and, with `via`, for one of its subagents)."""
    if (refusal := _owner_only(actor, "issues")) is not None:
        return refusal
    if profile is None:
        return Rejected(RejectionCode.NOT_FOUND, "No such agent.")
    if via is not None and not is_identifier(via):
        return Rejected(RejectionCode.FIELD_NOT_ALLOWED, "A subagent name is a short identifier.")
    if active_exists:
        return Rejected(RejectionCode.ALREADY_EXISTS, "That agent already has an active token.")
    payload = {"agent_id": profile.id, "via": via}
    return Event(EventType.TOKEN_ISSUED, token_id, actor, payload)


def decide_revoke_token(actor: Actor, token: AgentToken | None) -> Event | Rejected:
    if (refusal := _owner_only(actor, "revokes")) is not None:
        return refusal
    if token is None:
        return Rejected(RejectionCode.NOT_FOUND, "No such token.")
    if token.revoked_at is not None:
        return Rejected(RejectionCode.WRONG_STATUS, "The token was already revoked.")
    payload = {"agent_id": token.agent_id, "via": token.via}
    return Event(EventType.TOKEN_REVOKED, token.id, actor, payload)


def decide_list_tokens(actor: Actor) -> Rejected | None:
    """Only the owner lists tokens (handles, agents and dates; never a secret or a hash)."""
    return _owner_only(actor, "lists")


def should_touch(now: datetime, last_used_at: datetime | None) -> bool:
    """Refresh `last_used_at` at most once a minute, so authenticating stays a read."""
    return last_used_at is None or now - last_used_at >= TOUCH_EVERY


def actor_for(profile: AgentProfile, token: AgentToken) -> Actor:
    """The only place an `Actor` is built from stored facts, never from what a client sent."""
    if profile.id != token.agent_id:
        raise ValueError("The token belongs to another profile.")
    return Actor(profile.kind, profile.id, token.via)
