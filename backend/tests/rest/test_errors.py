"""The table from a `Rejected` to an HTTP status, and the body the client receives."""

import json

import pytest
from fastapi.responses import JSONResponse

from kairos.adapters.http.errors import Problem, problem_response, status_for
from kairos.domain.decision import GateCode, GateFailure, Rejected, RejectionCode

# Written by hand from design §5.7, so the table cannot be checked against itself.
EXPECTED: dict[RejectionCode, int] = {
    RejectionCode.NOT_PERMITTED: 403,
    RejectionCode.OUT_OF_SCOPE: 403,
    RejectionCode.NOT_FOUND: 404,
    RejectionCode.EMPTY_TEXT: 422,
    RejectionCode.FIELD_NOT_ALLOWED: 422,
    RejectionCode.REASON_REQUIRED: 422,
    RejectionCode.WEAK_PASSWORD: 422,
    RejectionCode.UNKNOWN_CRITERION: 422,
    RejectionCode.UNKNOWN_SUBTASK: 422,
    RejectionCode.UNKNOWN_DEPENDENCY: 422,
    RejectionCode.ALREADY_EXISTS: 409,
    RejectionCode.DUPLICATE_REQUEST: 409,
    RejectionCode.REQUEST_NOT_PENDING: 409,
    RejectionCode.WRONG_STATUS: 409,
    RejectionCode.ALREADY_ASSIGNED: 409,
    RejectionCode.QUEUE_FULL: 409,
    RejectionCode.GATE_FAILED: 409,
    RejectionCode.INVALID_TRANSITION: 409,
    RejectionCode.DEPENDENCY_CYCLE: 409,
    RejectionCode.NOT_ASSIGNED: 409,
    RejectionCode.DUPLICATE_SUBTASK: 409,
    RejectionCode.STALE: 409,
    RejectionCode.TOO_MANY_PENDING: 429,
}


def _body(response: JSONResponse) -> dict[str, object]:
    return json.loads(bytes(response.body))


def test_the_hand_written_table_names_every_rejection_code():
    assert set(EXPECTED) == set(RejectionCode)


@pytest.mark.parametrize("code", list(RejectionCode))
def test_every_rejection_code_has_the_status_the_design_gives_it(code: RejectionCode):
    assert status_for(code) == EXPECTED[code]


def test_a_rejection_becomes_a_problem_with_its_status_and_no_gates():
    response = problem_response(Rejected(RejectionCode.NOT_FOUND, "No such task."))
    assert response.status_code == 404
    assert _body(response) == {
        "code": "not_found",
        "message": "No such task.",
        "gates": [],
    }


def test_a_failed_gate_lists_every_gate_that_failed():
    rejected = Rejected(
        RejectionCode.GATE_FAILED,
        "The task cannot go to review.",
        (
            GateFailure(GateCode.NO_CRITERIA, "It has no acceptance criteria."),
            GateFailure(GateCode.PENDING_SUBTASKS, "A subtask is still open."),
        ),
    )
    response = problem_response(rejected)
    assert response.status_code == 409
    assert _body(response)["gates"] == [
        {"code": "no_criteria", "message": "It has no acceptance criteria."},
        {"code": "pending_subtasks", "message": "A subtask is still open."},
    ]


def test_the_problem_model_is_what_the_body_validates_against():
    body = _body(problem_response(Rejected(RejectionCode.QUEUE_FULL, "Full.")))
    assert Problem.model_validate(body).code == "queue_full"
