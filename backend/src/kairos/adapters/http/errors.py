"""From a domain `Rejected` to an HTTP response: one pure table and one body shape."""

from typing import Any

from fastapi import Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel

from kairos.domain.decision import Rejected, RejectionCode

_FORBIDDEN = 403
_NOT_FOUND = 404
_CONFLICT = 409
_UNPROCESSABLE = 422
_TOO_MANY = 429

# Every code has an entry: a test fails when a `RejectionCode` is added without one.
_STATUS: dict[RejectionCode, int] = {
    RejectionCode.NOT_PERMITTED: _FORBIDDEN,
    RejectionCode.OUT_OF_SCOPE: _FORBIDDEN,
    RejectionCode.NOT_FOUND: _NOT_FOUND,
    # Input problems: the request cannot be right whatever the state is.
    RejectionCode.EMPTY_TEXT: _UNPROCESSABLE,
    RejectionCode.FIELD_NOT_ALLOWED: _UNPROCESSABLE,
    RejectionCode.REASON_REQUIRED: _UNPROCESSABLE,
    RejectionCode.WEAK_PASSWORD: _UNPROCESSABLE,
    RejectionCode.UNKNOWN_CRITERION: _UNPROCESSABLE,
    RejectionCode.UNKNOWN_SUBTASK: _UNPROCESSABLE,
    RejectionCode.UNKNOWN_DEPENDENCY: _UNPROCESSABLE,
    # State conflicts: the request is fine, the world is not ready for it.
    RejectionCode.ALREADY_EXISTS: _CONFLICT,
    RejectionCode.DUPLICATE_REQUEST: _CONFLICT,
    RejectionCode.REQUEST_NOT_PENDING: _CONFLICT,
    RejectionCode.WRONG_STATUS: _CONFLICT,
    RejectionCode.ALREADY_ASSIGNED: _CONFLICT,
    RejectionCode.QUEUE_FULL: _CONFLICT,
    RejectionCode.GATE_FAILED: _CONFLICT,
    RejectionCode.INVALID_TRANSITION: _CONFLICT,
    RejectionCode.DEPENDENCY_CYCLE: _CONFLICT,
    RejectionCode.NOT_ASSIGNED: _CONFLICT,
    RejectionCode.DUPLICATE_SUBTASK: _CONFLICT,
    RejectionCode.STALE: _CONFLICT,
    RejectionCode.TOO_MANY_PENDING: _TOO_MANY,
}


def status_for(code: RejectionCode) -> int:
    return _STATUS[code]


class GateProblem(BaseModel):
    code: str
    message: str


class Problem(BaseModel):
    """The body of every refusal that comes from a domain rule."""

    code: str
    message: str
    gates: list[GateProblem]


def problem_of(rejected: Rejected) -> Problem:
    """The body every door (REST and MCP) answers a domain refusal with."""
    return Problem(
        code=rejected.code.value,
        message=rejected.message,
        gates=[GateProblem(code=g.code.value, message=g.message) for g in rejected.gates],
    )


def problem_response(rejected: Rejected) -> JSONResponse:
    return JSONResponse(problem_of(rejected).model_dump(), status_code=status_for(rejected.code))


class ApiErrorBody(BaseModel):
    """A refusal by the guard (not logged in, bad CSRF token or origin): no gates."""

    code: str
    message: str


class FieldProblem(BaseModel):
    loc: list[str | int]
    msg: str
    type: str


class InvalidRequest(BaseModel):
    """A body or parameter that is not valid: the fields that failed, never their values."""

    code: str
    message: str
    errors: list[FieldProblem]


PROBLEM_RESPONSES: dict[int | str, dict[str, Any]] = {
    401: {"model": ApiErrorBody},
    403: {"model": Problem | ApiErrorBody},
    404: {"model": Problem},
    409: {"model": Problem},
    422: {"model": Problem | InvalidRequest},
}
"""What a route may answer besides its result, for the generated contract: each status with the
model its real body validates against (`tests/rest/test_contract.py` checks them)."""


class Refused(Exception):
    """Raised by a route when the domain said no; the handler turns it into a `Problem`."""

    def __init__(self, rejected: Rejected) -> None:
        super().__init__(rejected.message)
        self.rejected = rejected


def or_refuse[T](result: T | Rejected) -> T:
    """The decision's `Allowed` side, or raise `Refused` for the `Rejected` one."""
    if isinstance(result, Rejected):
        raise Refused(result)
    return result


def handle_refused(_request: Request, exc: Exception) -> JSONResponse:
    assert isinstance(exc, Refused)
    return problem_response(exc.rejected)
