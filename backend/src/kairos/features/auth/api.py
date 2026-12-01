"""`/api/session`: log in, ask for a fresh CSRF token, log out."""

from datetime import datetime

from fastapi import APIRouter, Request, Response
from pydantic import BaseModel, Field

from kairos.domain.auth import ABSOLUTE_LIMIT, MAX_PASSWORD_LENGTH
from kairos.features.auth.guard import COOKIE_NAME, ApiError
from kairos.features.auth.service import AuthService, LoggedIn, Session

router = APIRouter(prefix="/api/session", tags=["session"])


class LoginRequest(BaseModel):
    password: str = Field(min_length=1, max_length=MAX_PASSWORD_LENGTH, repr=False)


class SessionResponse(BaseModel):
    csrf_token: str
    expires_at: datetime


@router.post("", operation_id="login")
def login(body: LoginRequest, request: Request, response: Response) -> SessionResponse:
    auth: AuthService = request.app.state.auth
    result = auth.login(body.password)
    if not isinstance(result, LoggedIn):
        if result.kind == "locked":
            raise ApiError(
                429,
                "locked",
                "Too many failed attempts. Try again later.",
                headers={"Retry-After": str(result.retry_after)},
            )
        raise ApiError(401, "invalid_credentials", "The password is not correct.")
    response.set_cookie(
        COOKIE_NAME,
        result.session_token,
        max_age=int(ABSOLUTE_LIMIT.total_seconds()),
        path="/",
        httponly=True,
        samesite="strict",
        secure=request.app.state.settings.cookie_secure,
    )
    return SessionResponse(csrf_token=result.csrf_token, expires_at=result.expires_at)


@router.get("", operation_id="get_session")
def get_session(request: Request) -> SessionResponse:
    """The session's CSRF token, so a page can recover it after a reload. It never changes."""
    session: Session = request.state.session
    return SessionResponse(csrf_token=session.csrf_token, expires_at=session.expires_at)


@router.delete("", operation_id="logout", status_code=204)
def logout(request: Request, response: Response) -> None:
    auth: AuthService = request.app.state.auth
    auth.logout(request.state.session)
    response.delete_cookie(COOKIE_NAME, path="/")
