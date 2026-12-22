import json
from datetime import UTC, datetime

import pytest
from alembic.autogenerate import compare_metadata
from alembic.migration import MigrationContext
from sqlalchemy import Connection, Engine, inspect, text

from kairos.adapters.db.migrate import downgrade, upgrade
from kairos.adapters.db.schema import metadata
from kairos.domain.actor import Actor, ActorKind
from kairos.domain.events import Event, EventType
from kairos.features.history.log import append_events
from kairos.features.history.verify import verify_chain

EXPECTED_TABLES = {
    "access_requests",
    "agent_tokens",
    "agents",
    "approval_requests",
    "comments",
    "criteria",
    "dependencies",
    "events",
    "evidence",
    "items",
    "owner",
    "project_proposals",
    "sessions",
    "task_types",
}


def _tables(engine: Engine) -> set[str]:
    return set(inspect(engine).get_table_names()) - {"alembic_version"}


def test_upgrade_creates_every_table(migrated_engine: Engine):
    assert _tables(migrated_engine) == EXPECTED_TABLES


def test_upgrade_is_idempotent(migrated_engine: Engine):
    upgrade(migrated_engine)
    assert _tables(migrated_engine) == EXPECTED_TABLES


def test_downgrade_to_base_removes_everything_and_upgrade_restores_it(migrated_engine: Engine):
    downgrade(migrated_engine, "base")
    assert _tables(migrated_engine) == set()
    with migrated_engine.connect() as connection:
        triggers = connection.execute(text("SELECT name FROM sqlite_master WHERE type = 'trigger'"))
        assert triggers.all() == []
    upgrade(migrated_engine)
    assert _tables(migrated_engine) == EXPECTED_TABLES


# Alembic cannot compare an expression-based index (`coalesce(via, '')`); the next test and
# `tests/db/test_schema.py` check that one by its effect instead.
@pytest.mark.filterwarnings("ignore:autogenerate skipping metadata-specified expression-based")
@pytest.mark.filterwarnings("ignore:Skipped unsupported reflection of expression-based index")
def test_the_migrated_database_matches_the_table_definitions(conn: Connection):
    context = MigrationContext.configure(conn, opts={"compare_type": True})
    assert compare_metadata(context, metadata) == []


def test_the_five_task_types_are_seeded(conn: Connection):
    rows = conn.execute(text("SELECT name, required_fields FROM task_types ORDER BY name")).all()
    assert [name for name, _ in rows] == ["bug", "chore", "feature", "personal", "research"]
    required = {name: set(json.loads(fields)) for name, fields in rows}
    assert required["bug"] == {"description"}
    assert required["feature"] == {"description", "priority"}
    assert required["chore"] == set()


def test_the_defense_triggers_and_indexes_exist(conn: Connection):
    def names(kind: str) -> set[str]:
        rows = conn.execute(
            text("SELECT name FROM sqlite_master WHERE type = :kind"), {"kind": kind}
        )
        return {row[0] for row in rows}

    assert {"events_no_update", "events_no_delete", "events_chain_check"} <= names("trigger")
    assert {
        "one_in_progress_per_agent",
        "one_pending_request_per_task",
        "one_pending_proposal_per_project",
        "one_active_token_per_agent_via",
        "one_pending_access_request_per_agent",
    } <= names("index")


def test_downgrade_to_0004_drops_only_the_access_requests(migrated_engine: Engine):
    downgrade(migrated_engine, "0004")
    assert _tables(migrated_engine) == EXPECTED_TABLES - {"access_requests"}
    upgrade(migrated_engine)
    assert _tables(migrated_engine) == EXPECTED_TABLES


def test_downgrade_to_0003_drops_the_agent_tokens(migrated_engine: Engine):
    downgrade(migrated_engine, "0003")
    assert _tables(migrated_engine) == EXPECTED_TABLES - {"agent_tokens", "access_requests"}
    upgrade(migrated_engine)
    assert _tables(migrated_engine) == EXPECTED_TABLES


def test_downgrade_to_0002_drops_the_owner_and_sessions_tables(migrated_engine: Engine):
    downgrade(migrated_engine, "0002")
    dropped = {"owner", "sessions", "agent_tokens", "access_requests"}
    assert _tables(migrated_engine) == EXPECTED_TABLES - dropped
    upgrade(migrated_engine)
    assert _tables(migrated_engine) == EXPECTED_TABLES


def test_migration_0006_adds_two_indexes_and_leaves_the_history_alone(migrated_engine: Engine):
    downgrade(migrated_engine, "0005")
    owner = Actor(ActorKind.OWNER, "owner")
    at = datetime(2026, 12, 22, tzinfo=UTC)
    with migrated_engine.begin() as conn:
        events = [Event(EventType.STATUS_CHANGED, "t1", owner, {"n": n}) for n in range(3)]
        ids = iter("abc")
        append_events(conn, events, at, lambda: next(ids))
        before = conn.execute(text("SELECT * FROM events ORDER BY seq")).all()

    def indexes() -> set[str | None]:
        found = inspect(migrated_engine)
        return {i["name"] for table in ("events", "evidence") for i in found.get_indexes(table)}

    added = {"ix_events_type_entity", "ix_evidence_criterion"}
    assert not added & indexes()
    upgrade(migrated_engine)
    assert added <= indexes()
    with migrated_engine.connect() as conn:
        assert conn.execute(text("SELECT * FROM events ORDER BY seq")).all() == before
        assert verify_chain(conn).ok
