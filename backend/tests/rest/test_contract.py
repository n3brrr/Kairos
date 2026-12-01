"""The generated contract tells the truth: each error a route can return is declared with the
model its real body validates against (golden rule 4)."""

from typing import Any

import pytest
from fastapi.testclient import TestClient
from pydantic import BaseModel

from kairos.adapters.http.errors import ApiErrorBody, InvalidRequest, Problem

from .conftest import ORIGIN, Api, task_body


def _check(response: Any, status: int, model: type[BaseModel]) -> None:
    assert response.status_code == status, response.text
    model.model_validate(response.json())


def test_an_anonymous_refusal_is_an_api_error_body(api: Api):
    anonymous = TestClient(api.app, base_url=ORIGIN)
    _check(anonymous.get("/api/tasks"), 401, ApiErrorBody)


def test_a_csrf_or_origin_refusal_is_an_api_error_body_without_gates(api: Api, project: str):
    response = api.post("/api/tasks", task_body(), csrf=False)
    _check(response, 403, ApiErrorBody)
    assert "gates" not in response.json()
    with pytest.raises(ValueError):
        Problem.model_validate(response.json())


def test_a_domain_refusal_is_a_problem(api: Api, project: str):
    _check(api.get("/api/tasks/nope"), 404, Problem)
    api.post("/api/tasks", task_body(id="t1"))
    _check(api.post("/api/tasks", task_body(id="t1")), 409, Problem)
    api.post("/api/tasks/t1/move", {"to": "cancelled"})
    _check(api.post("/api/tasks/t1/move", {"to": "backlog"}), 422, Problem)  # reason_required


def test_an_invalid_body_is_an_invalid_request_with_the_failing_fields(api: Api, project: str):
    response = api.post("/api/tasks", task_body(priority="P9"))
    _check(response, 422, InvalidRequest)
    assert response.json()["errors"][0]["loc"] == ["body", "priority"]


def _refs(schema: dict[str, Any]) -> set[str]:
    members = schema.get("anyOf", [schema])
    return {m["$ref"].rsplit("/", 1)[1] for m in members}


def test_the_openapi_declares_every_error_with_the_model_of_its_real_body(api: Api):
    responses = api.app.openapi()["paths"]["/api/tasks"]["post"]["responses"]
    assert {"200", "401", "403", "404", "409", "422"} <= set(responses)

    def declared(code: str) -> set[str]:
        return _refs(responses[code]["content"]["application/json"]["schema"])

    assert declared("401") == {"ApiErrorBody"}
    assert declared("403") == {"Problem", "ApiErrorBody"}
    assert declared("404") == {"Problem"}
    assert declared("409") == {"Problem"}
    assert declared("422") == {"Problem", "InvalidRequest"}
    assert "HTTPValidationError" not in str(responses)
