"""An agent cannot put megabytes into the history or into every later read."""

from fastapi import FastAPI
from sqlalchemy import text

from .conftest import call, issue, make_task, register


def _events(app: FastAPI) -> int:
    with app.state.engine.connect() as conn:
        return conn.execute(text("SELECT count(*) FROM events")).scalar_one()


def _agent(app: FastAPI) -> str:
    register(app, "a1")
    make_task(app, "t1", "a1")
    return issue(app, "a1")


def test_a_comment_and_evidence_over_the_limit_are_tool_errors_that_write_nothing(
    live: str, app: FastAPI
):
    a1 = _agent(app)
    call(live, a1, "start_task", task_id="t1")
    before = _events(app)
    big = "x" * 50_001
    assert call(live, a1, "comment_task", task_id="t1", text=big).is_error
    evidence = call(
        live,
        a1,
        "attach_evidence",
        task_id="t1",
        criterion_id="c1",
        kind="command_output",
        content=big,
    )
    assert evidence.is_error
    assert _events(app) == before


def test_evidence_at_the_limit_is_accepted_and_a_read_stays_small(live: str, app: FastAPI):
    a1 = _agent(app)
    call(live, a1, "start_task", task_id="t1")
    ok = call(
        live,
        a1,
        "attach_evidence",
        task_id="t1",
        criterion_id="c1",
        kind="command_output",
        content="y" * 50_000,
    )
    assert not ok.is_error
    context = call(live, a1, "get_context")
    assert len(context.content[0].text) < 250_000  # the text appears once or twice, never more


def test_a_proposal_with_too_many_labels_or_steps_is_a_tool_error(live: str, app: FastAPI):
    a1 = _agent(app)
    base = {"title": "Docs", "type": "chore", "project_id": "p1"}
    before = _events(app)
    assert call(live, a1, "propose_task", task={**base, "labels": ["l"] * 51}).is_error
    steps = [{"id": f"s{i}", "title": "x"} for i in range(101)]
    assert call(live, a1, "propose_task", task={**base, "subtasks": steps}).is_error
    assert call(live, a1, "update_task", task_id="t1", labels=["l"] * 51).is_error
    assert _events(app) == before
