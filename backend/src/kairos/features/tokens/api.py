"""`/api/tokens`: the owner issues, lists and revokes agent tokens (the local command's twin)."""

from datetime import datetime

from fastapi import APIRouter, Request, Response
from pydantic import BaseModel

from kairos.adapters.http.edges import Identifier, Strict
from kairos.adapters.http.errors import PROBLEM_RESPONSES, or_refuse
from kairos.domain.tokens import AgentToken
from kairos.features.auth.guard import OwnerActor
from kairos.features.tokens.service import TokenService

router = APIRouter(prefix="/api/tokens", tags=["tokens"], responses=PROBLEM_RESPONSES)


class TokenResponse(BaseModel):
    """A token by its public handle: never the secret or its hash."""

    id: str
    agent_id: str
    via: str | None
    created_at: datetime
    last_used_at: datetime | None
    revoked_at: datetime | None


def token_response(token: AgentToken) -> TokenResponse:
    return TokenResponse(
        id=token.id,
        agent_id=token.agent_id,
        via=token.via,
        created_at=token.created_at,
        last_used_at=token.last_used_at,
        revoked_at=token.revoked_at,
    )


class IssueTokenRequest(Strict):
    agent_id: Identifier
    via: Identifier | None = None


class IssuedTokenResponse(BaseModel):
    """The only place the secret is ever returned. It cannot be read again."""

    token_id: str
    agent_id: str
    via: str | None
    secret: str


@router.get("", operation_id="list_tokens")
def list_tokens(request: Request, actor: OwnerActor) -> list[TokenResponse]:
    service: TokenService = request.app.state.tokens
    return [token_response(t) for t in or_refuse(service.list_tokens(actor))]


@router.post("", operation_id="issue_token")
def issue_token(
    body: IssueTokenRequest, request: Request, response: Response, actor: OwnerActor
) -> IssuedTokenResponse:
    service: TokenService = request.app.state.tokens
    issued = or_refuse(service.issue(actor, body.agent_id, body.via))
    response.headers["Cache-Control"] = "no-store"
    return IssuedTokenResponse(
        token_id=issued.token_id, agent_id=issued.agent_id, via=issued.via, secret=issued.secret
    )


@router.post("/{token_id}/revoke", operation_id="revoke_token")
def revoke_token(token_id: str, request: Request, actor: OwnerActor) -> TokenResponse:
    service: TokenService = request.app.state.tokens
    return token_response(or_refuse(service.revoke(actor, token_id)))
