"""Text that arrives from a client has a size limit: it lands in an append-only history that
can never be trimmed, and it is sent back whole every time a task is read."""

import pytest
from pydantic import BaseModel, ValidationError

from kairos.adapters.http.edges import (
    MAX_FREE_TEXT,
    MAX_LABELS,
    MAX_LONG_TEXT,
    MAX_TEXT,
    CleanText,
    FreeText,
    Labels,
    LongText,
)

from .conftest import Api, task_body


class Body(BaseModel):
    clean: CleanText = "x"
    long: LongText = "x"
    free: FreeText = ""
    labels: Labels = []


def test_the_limits_are_the_ones_the_design_names():
    assert (MAX_TEXT, MAX_LONG_TEXT, MAX_FREE_TEXT, MAX_LABELS) == (10_000, 50_000, 50_000, 50)


@pytest.mark.parametrize(
    ("field", "limit"), [("clean", MAX_TEXT), ("long", MAX_LONG_TEXT), ("free", MAX_FREE_TEXT)]
)
def test_text_at_the_limit_is_accepted_and_one_more_character_is_not(field: str, limit: int):
    assert len(getattr(Body.model_validate({field: "a" * limit}), field)) == limit
    with pytest.raises(ValidationError):
        Body.model_validate({field: "a" * (limit + 1)})


def test_the_limit_counts_what_is_kept_after_stripping():
    assert Body(clean=" " * 50 + "a" * MAX_TEXT + " " * 50).clean == "a" * MAX_TEXT


def test_long_text_is_still_never_blank_or_unstorable():
    for bad in ("", "   ", "a\x00b", "\ud800"):
        with pytest.raises(ValidationError):
            Body(long=bad)


def test_a_task_may_carry_at_most_fifty_labels():
    assert len(Body(labels=["a"] * MAX_LABELS).labels) == MAX_LABELS
    with pytest.raises(ValidationError):
        Body(labels=["a"] * (MAX_LABELS + 1))


@pytest.mark.parametrize(
    "changes",
    [
        {"title": "t" * (MAX_TEXT + 1)},
        {"description": "d" * (MAX_FREE_TEXT + 1)},
        {"labels": ["l"] * (MAX_LABELS + 1)},
        {"criteria": [{"id": f"c{i}", "text": "x"} for i in range(101)]},
        {"subtasks": [{"id": f"s{i}", "title": "x"} for i in range(101)]},
    ],
)
def test_the_rest_api_refuses_what_is_too_big_and_writes_nothing(
    api: Api, project: str, changes: dict[str, object]
):
    before = api.event_count()
    response = api.post("/api/tasks", task_body(**changes))
    assert response.status_code == 422
    assert api.event_count() == before
