from collections.abc import Callable, Iterator
from datetime import UTC, datetime, timedelta
from itertools import count
from pathlib import Path

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import Engine

from kairos.config import Settings
from kairos.features.auth.hasher import PasswordHasher
from kairos.features.auth.service import AuthService
from kairos.main import create_app

PASSWORD = "correct horse battery"
START = datetime(2026, 11, 30, 12, 0, tzinfo=UTC)


class FakeClock:
    """A clock the test moves by hand."""

    def __init__(self) -> None:
        self.now = START

    def __call__(self) -> datetime:
        return self.now

    def advance(self, **delta: float) -> None:
        self.now += timedelta(**delta)


@pytest.fixture
def clock() -> FakeClock:
    return FakeClock()


@pytest.fixture
def cheap_hasher() -> PasswordHasher:
    """Real argon2id, with parameters small enough for a test suite."""
    return PasswordHasher(time_cost=1, memory_cost=8, parallelism=1)


@pytest.fixture
def make_service(clock: FakeClock, cheap_hasher: PasswordHasher) -> Callable[[Engine], AuthService]:
    def _make(engine: Engine) -> AuthService:
        ids = count(1)
        tokens = count(1)
        return AuthService(
            engine,
            clock,
            lambda: f"id{next(ids)}",
            cheap_hasher,
            lambda: f"token-{next(tokens):04d}-" + "x" * 30,
        )

    return _make


@pytest.fixture
def service(migrated_engine: Engine, make_service: Callable[[Engine], AuthService]) -> AuthService:
    return make_service(migrated_engine)


ORIGIN = "http://localhost:8000"


@pytest.fixture
def app(tmp_path: Path, clock: FakeClock, cheap_hasher: PasswordHasher) -> FastAPI:
    """The real app over a fresh database, with a hand-moved clock and a cheap hasher."""
    settings = Settings(data_dir=tmp_path / "data")
    return create_app(settings, hasher=cheap_hasher, clock=clock)


@pytest.fixture
def api(app: FastAPI) -> Iterator[TestClient]:
    """A client of the running app (the lifespan has run) and an owner who has not logged in."""
    with TestClient(app, base_url=ORIGIN) as client:
        app.state.auth.create_owner(PASSWORD)
        yield client
