"""What an agent can read: its own context, its tasks, and one task it may see."""

from typing import Any

import pytest
from fastapi import FastAPI

from kairos.adapters.http.errors import Problem
from kairos.domain.actor import ActorKind
from kairos.domain.status import Status

from .conftest import call, issue, make_task, register

FOREIGN_HEADERS = {"X-Kairos-Via": "reviewer", "X-Kairos-Kind": "owner", "X-Actor-Id": "owner"}


def _problem(result: Any) -> Problem:
    text: str = result.content[0].text
    return Problem.model_validate_json(text[text.index("{") :])


def _setup(app: FastAPI) -> tuple[str, str]:
    """Agents a1 and a2, a task of each, and the token of each."""
    register(app, "a1")
    register(app, "a2")
    make_task(app, "t1", "a1")
    make_task(app, "t2", "a2")
    return issue(app, "a1"), issue(app, "a2")


def test_get_context_shows_the_profile_the_queue_and_who_the_server_thinks_you_are(
    live: str, app: FastAPI
):
    a1, _ = _setup(app)
    context = call(live, a1, "get_context").structured_content
    assert context["identity"] == {"id": "a1", "kind": "agent", "via": None}
    assert context["profile"]["id"] == "a1" and context["profile"]["queue_limit"] == 3
    assert [t["id"] for t in context["tasks"]] == ["t1"]
    assert context["in_progress"] is None


def test_get_context_names_the_task_in_progress(live: str, app: FastAPI):
    register(app, "a1")
    make_task(app, "t1", "a1", Status.IN_PROGRESS)
    context = call(live, issue(app, "a1"), "get_context").structured_content
    assert context["in_progress"] == "t1"


def test_get_context_holds_no_secret(live: str, app: FastAPI):
    a1, _ = _setup(app)
    result = call(live, a1, "get_context")
    assert a1 not in result.content[0].text
    assert "token" not in result.content[0].text.lower().replace("tokens", "")
    assert "hash" not in result.content[0].text.lower()


def test_an_agent_lists_only_the_tasks_it_carries(live: str, app: FastAPI):
    a1, a2 = _setup(app)
    mine = call(live, a1, "list_my_tasks").structured_content["result"]
    theirs = call(live, a2, "list_my_tasks").structured_content["result"]
    assert [t["id"] for t in mine] == ["t1"] and [t["id"] for t in theirs] == ["t2"]
    assert call(live, a1, "list_my_tasks", status="in_progress").structured_content["result"] == []


def test_an_agent_reads_its_task_and_not_anothers_and_the_refusals_look_alike(
    live: str, app: FastAPI
):
    a1, _ = _setup(app)
    own = call(live, a1, "get_task", task_id="t1")
    assert not own.is_error and own.structured_content["id"] == "t1"
    foreign = call(live, a1, "get_task", task_id="t2")
    missing = call(live, a1, "get_task", task_id="t99")
    assert foreign.is_error and missing.is_error
    assert _problem(foreign) == _problem(missing)  # it does not say whether t2 exists


# A lone surrogate cannot be sent by the SDK client at all; `Identifier` refuses it (tests/rest).
@pytest.mark.parametrize("task_id", ["a/b", "..", "", " t1", "t1\x00", "x" * 129])
def test_an_id_no_url_could_hold_is_a_tool_error_and_the_session_goes_on(
    live: str, app: FastAPI, task_id: str
):
    a1, _ = _setup(app)
    assert call(live, a1, "get_task", task_id=task_id).is_error
    assert not call(live, a1, "get_task", task_id="t1").is_error


# --- who is calling is decided per request, by the server ------------------------------------


def test_two_tokens_are_two_identities_request_by_request(live: str, app: FastAPI):
    a1, a2 = _setup(app)
    first = call(live, a1, "get_context").structured_content["identity"]["id"]
    second = call(live, a2, "get_context").structured_content["identity"]["id"]
    third = call(live, a1, "get_context").structured_content["identity"]["id"]
    assert (first, second, third) == ("a1", "a2", "a1")


def test_the_via_of_a_token_comes_from_the_token(live: str, app: FastAPI):
    register(app, "o1", ActorKind.ORCHESTRATOR)
    session = call(live, issue(app, "o1"), "get_context").structured_content["identity"]
    subagent = call(live, issue(app, "o1", "reviewer"), "get_context").structured_content[
        "identity"
    ]
    assert session == {"id": "o1", "kind": "orchestrator", "via": None}
    assert subagent == {"id": "o1", "kind": "orchestrator", "via": "reviewer"}


def test_a_via_a_kind_or_an_id_sent_by_the_client_is_ignored(live: str, app: FastAPI):
    a1, _ = _setup(app)
    identity = call(live, a1, "get_context", FOREIGN_HEADERS).structured_content["identity"]
    assert identity == {"id": "a1", "kind": "agent", "via": None}
