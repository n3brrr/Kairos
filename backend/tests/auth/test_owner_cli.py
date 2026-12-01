from collections.abc import Callable, Iterator
from pathlib import Path

import pytest
from sqlalchemy import Engine

from kairos.adapters.db.engine import make_engine
from kairos.adapters.runtime import system_clock, uuid_ids
from kairos.features.auth.hasher import PasswordHasher
from kairos.features.auth.service import AuthService, LoggedIn, LoginRefused
from kairos.features.owner.cli import main

from .conftest import PASSWORD

NEW_PASSWORD = "another long password"


def _answers(*texts: str) -> Callable[[str], str]:
    queue = iter(texts)
    return lambda _prompt: next(queue)


@pytest.fixture
def hasher() -> PasswordHasher:
    return PasswordHasher(time_cost=1, memory_cost=8, parallelism=1)


@pytest.fixture
def data_dir(tmp_path: Path) -> Path:
    folder = tmp_path / "data"
    folder.mkdir()
    return folder


@pytest.fixture
def service(data_dir: Path, hasher: PasswordHasher) -> Iterator[AuthService]:
    engine: Engine = make_engine(data_dir / "kairos.db")
    yield AuthService(engine, system_clock, uuid_ids, hasher)
    engine.dispose()


def _run(command: str, data_dir: Path, hasher: PasswordHasher, *answers: str) -> int:
    return main([command, "--data-dir", str(data_dir)], prompt=_answers(*answers), hasher=hasher)


def test_create_makes_the_owner_who_can_then_log_in(
    data_dir: Path, hasher: PasswordHasher, service: AuthService, capsys: pytest.CaptureFixture[str]
):
    assert _run("create", data_dir, hasher, PASSWORD, PASSWORD) == 0
    assert isinstance(service.login(PASSWORD), LoggedIn)
    out = capsys.readouterr()
    assert PASSWORD not in out.out + out.err


def test_create_refuses_a_second_owner_before_asking_for_a_password(
    data_dir: Path, hasher: PasswordHasher, capsys: pytest.CaptureFixture[str]
):
    assert _run("create", data_dir, hasher, PASSWORD, PASSWORD) == 0
    # no answers are given: if it asked for one, the iterator would raise StopIteration
    assert _run("create", data_dir, hasher) == 1
    assert "already" in capsys.readouterr().err.lower()


@pytest.mark.parametrize(
    ("first", "second", "needle"),
    [(PASSWORD, PASSWORD + "x", "do not match"), ("short", "short", "at least 12")],
)
def test_create_refuses_a_mismatch_and_a_weak_password(
    data_dir: Path,
    hasher: PasswordHasher,
    service: AuthService,
    capsys: pytest.CaptureFixture[str],
    first: str,
    second: str,
    needle: str,
):
    assert _run("create", data_dir, hasher, first, second) == 1
    out = capsys.readouterr()
    assert needle in out.err
    assert first not in out.out + out.err
    assert service.login(first) == LoginRefused("invalid", None)  # still no owner


def test_set_password_needs_an_owner(
    data_dir: Path, hasher: PasswordHasher, capsys: pytest.CaptureFixture[str]
):
    assert _run("set-password", data_dir, hasher) == 1
    assert "no owner" in capsys.readouterr().err.lower()


def test_set_password_changes_it_and_ends_every_session(
    data_dir: Path, hasher: PasswordHasher, service: AuthService
):
    _run("create", data_dir, hasher, PASSWORD, PASSWORD)
    logged = service.login(PASSWORD)
    assert isinstance(logged, LoggedIn)
    assert _run("set-password", data_dir, hasher, NEW_PASSWORD, NEW_PASSWORD) == 0
    assert service.authenticate(logged.session_token) is None
    assert isinstance(service.login(PASSWORD), LoginRefused)
    assert isinstance(service.login(NEW_PASSWORD), LoggedIn)


def test_a_missing_data_folder_exits_two(
    tmp_path: Path, hasher: PasswordHasher, capsys: pytest.CaptureFixture[str]
):
    assert _run("create", tmp_path / "nope", hasher) == 2
    assert "nope" in capsys.readouterr().err


def test_the_command_is_required():
    with pytest.raises(SystemExit) as stop:
        main([])
    assert stop.value.code == 2


def test_the_command_says_where_the_account_was_written(
    data_dir: Path, hasher: PasswordHasher, capsys: pytest.CaptureFixture[str]
):
    assert _run("create", data_dir, hasher, PASSWORD, PASSWORD) == 0
    assert str(data_dir / "kairos.db") in capsys.readouterr().out


@pytest.mark.parametrize("error", [EOFError, KeyboardInterrupt])
def test_a_closed_prompt_or_ctrl_c_is_a_clean_refusal(
    data_dir: Path,
    hasher: PasswordHasher,
    capsys: pytest.CaptureFixture[str],
    error: type[BaseException],
):
    def interrupted(_prompt: str) -> str:
        raise error

    code = main(["create", "--data-dir", str(data_dir)], prompt=interrupted, hasher=hasher)
    assert code == 1
    assert "Traceback" not in capsys.readouterr().err
