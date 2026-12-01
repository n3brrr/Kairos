"""`python -m kairos.features.agents token ...`: the owner's local command for agent tokens."""

import re
import sqlite3
from pathlib import Path

import pytest

from kairos.adapters.db.engine import make_engine
from kairos.adapters.db.migrate import upgrade
from kairos.domain.actor import ActorKind, AgentProfile
from kairos.features.agents.cli import main
from kairos.features.registry.repository import RegistryRepository

SECRET = re.compile(r"kai_[A-Za-z0-9_-]{43}")


@pytest.fixture
def data_dir(tmp_path: Path) -> Path:
    """A data folder whose database already holds the agent `a1`."""
    engine = make_engine(tmp_path / "kairos.db")
    upgrade(engine)
    with engine.begin() as conn:
        profile = AgentProfile("a1", ActorKind.AGENT, frozenset({"bug"}), frozenset({"p1"}))
        RegistryRepository(conn).save_agent(profile)
    engine.dispose()
    return tmp_path


def _run(capsys: pytest.CaptureFixture[str], *argv: str, folder: Path) -> tuple[int, str, str]:
    code = main([*argv, "--data-dir", str(folder)])
    captured = capsys.readouterr()
    return code, captured.out, captured.err


def test_issue_prints_the_secret_exactly_once_and_says_it_cannot_be_shown_again(
    data_dir: Path, capsys: pytest.CaptureFixture[str]
):
    code, out, _ = _run(capsys, "token", "issue", "a1", folder=data_dir)
    assert code == 0
    found = SECRET.findall(out)
    assert len(found) == 1 and out.count(found[0]) == 1
    assert "cannot be shown again" in out
    assert re.search(r"tok_[0-9a-f]{16}", out)


def test_list_never_shows_a_secret(data_dir: Path, capsys: pytest.CaptureFixture[str]):
    _, issued, _ = _run(capsys, "token", "issue", "a1", "--via", "reviewer", folder=data_dir)
    secret = SECRET.findall(issued)[0]
    code, out, _ = _run(capsys, "token", "list", folder=data_dir)
    assert code == 0
    assert secret not in out and not SECRET.search(out)
    assert "a1" in out and "reviewer" in out and "active" in out


def test_the_database_holds_the_hash_and_not_the_secret(
    data_dir: Path, capsys: pytest.CaptureFixture[str]
):
    _, out, _ = _run(capsys, "token", "issue", "a1", folder=data_dir)
    secret = SECRET.findall(out)[0]
    with sqlite3.connect(data_dir / "kairos.db") as raw:
        dump = "\n".join(raw.iterdump())
    assert secret not in dump


def test_revoke_ends_the_token_and_a_second_revoke_is_refused(
    data_dir: Path, capsys: pytest.CaptureFixture[str]
):
    _, out, _ = _run(capsys, "token", "issue", "a1", folder=data_dir)
    handle = re.search(r"tok_[0-9a-f]{16}", out)
    assert handle is not None
    code, _, _ = _run(capsys, "token", "revoke", handle.group(0), folder=data_dir)
    assert code == 0
    _, listed, _ = _run(capsys, "token", "list", folder=data_dir)
    assert "revoked" in listed
    code, _, err = _run(capsys, "token", "revoke", handle.group(0), folder=data_dir)
    assert code == 1 and "already revoked" in err


def test_a_refusal_exits_1_with_a_message_on_stderr(
    data_dir: Path, capsys: pytest.CaptureFixture[str]
):
    code, out, err = _run(capsys, "token", "issue", "ghost", folder=data_dir)
    assert code == 1 and "No such agent" in err and not SECRET.search(out)
    code, _, err = _run(capsys, "token", "revoke", "tok_unknown", folder=data_dir)
    assert code == 1 and "No such token" in err
    code, _, err = _run(capsys, "token", "issue", "a1", "--via", "not a name", folder=data_dir)
    assert code == 1 and err


def test_a_second_active_token_is_refused_until_the_first_is_revoked(
    data_dir: Path, capsys: pytest.CaptureFixture[str]
):
    _run(capsys, "token", "issue", "a1", folder=data_dir)
    code, _, err = _run(capsys, "token", "issue", "a1", folder=data_dir)
    assert code == 1 and "already has an active token" in err


def test_a_missing_data_folder_exits_2(tmp_path: Path, capsys: pytest.CaptureFixture[str]):
    code, _, err = _run(capsys, "token", "list", folder=tmp_path / "nowhere")
    assert code == 2 and "No data folder" in err
