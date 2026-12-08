"""`tools/kairos_agent.py`: ask to join Kairos, then start a session with the secret."""

import hashlib
import json
import threading
from collections.abc import Iterator
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
from typing import Any

import kairos_agent
import pytest

from kairos.domain.tokens import well_formed


class Stub:
    """A server that answers every post with one reply and keeps what it was sent."""

    def __init__(self) -> None:
        self.status = 200
        self.reply: str = json.dumps({"id": "acc_1", "code": "A1B2C3"})
        self.posts: list[dict[str, Any]] = []
        self.headers: list[dict[str, str]] = []
        self.url = ""


@pytest.fixture
def server() -> Iterator[Stub]:
    stub = Stub()

    class Handler(BaseHTTPRequestHandler):
        def do_POST(self) -> None:
            length = int(self.headers["Content-Length"])
            stub.posts.append({"path": self.path, **json.loads(self.rfile.read(length))})
            stub.headers.append({k.lower(): v for k, v in self.headers.items()})
            self.send_response(stub.status)
            self.end_headers()
            self.wfile.write(stub.reply.encode())

        def log_message(self, format: str, *args: Any) -> None:
            pass

    httpd = HTTPServer(("127.0.0.1", 0), Handler)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    stub.url = f"http://127.0.0.1:{httpd.server_port}"
    yield stub
    httpd.shutdown()
    httpd.server_close()


@pytest.fixture(autouse=True)
def home(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    folder = tmp_path / "home"
    monkeypatch.setenv("KAIROS_HOME", str(folder))
    return folder


def _join(server: Stub, *args: str) -> int:
    return kairos_agent.main(["join", *args, "--url", server.url])


def _saved(home: Path, agent: str = "builder") -> dict[str, str]:
    return json.loads((home / "agents" / f"{agent}.json").read_text(encoding="utf-8"))


def test_join_sends_only_the_hash_of_a_well_formed_secret(
    server: Stub, home: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    assert _join(server, "builder", "--projects", "kairos") == 0

    saved = _saved(home)
    assert well_formed(saved["secret"])
    assert saved["kind"] == "agent"
    assert saved["url"] == server.url
    [post] = server.posts
    assert post == {
        "path": "/api/access-requests",
        "agent_id": "builder",
        "kind": "agent",
        "task_types": ["bug", "feature", "chore", "research"],
        "project_ids": ["kairos"],
        "token_hash": hashlib.sha256(saved["secret"].encode()).hexdigest(),
    }
    assert "origin" not in server.headers[0]
    said = capsys.readouterr()
    assert "Request sent. Code: A1B2C3" in said.out
    assert "start builder" in said.out
    assert saved["secret"] not in said.out + said.err


def test_join_as_orchestrator_with_chosen_types(server: Stub, home: Path) -> None:
    assert _join(server, "boss", "--orchestrator", "--types", "bug, chore") == 0

    assert server.posts[0]["kind"] == "orchestrator"
    assert server.posts[0]["task_types"] == ["bug", "chore"]
    assert server.posts[0]["project_ids"] == []
    assert _saved(home, "boss")["kind"] == "orchestrator"


def test_a_refusal_leaves_the_working_secret_as_it_was(
    server: Stub, home: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    _join(server, "builder")
    before = (home / "agents" / "builder.json").read_bytes()
    capsys.readouterr()
    server.status = 409
    server.reply = json.dumps({"code": "already_exists", "message": "That agent already exists."})

    assert _join(server, "builder") == 1

    assert (home / "agents" / "builder.json").read_bytes() == before
    said = capsys.readouterr()
    assert "That agent already exists." in said.err
    assert "Code" not in said.out


def test_an_answer_that_is_not_kairos_saves_nothing(server: Stub, home: Path) -> None:
    server.reply = "<html>another app</html>"

    assert _join(server, "builder") == 1

    assert not (home / "agents" / "builder.json").exists()


def test_a_secret_for_another_server_is_not_overwritten(
    server: Stub, home: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    _join(server, "builder")
    before = (home / "agents" / "builder.json").read_bytes()
    server.posts.clear()

    assert kairos_agent.main(["join", "builder", "--url", "http://127.0.0.1:1"]) == 1

    assert (home / "agents" / "builder.json").read_bytes() == before
    assert server.posts == []
    assert server.url in capsys.readouterr().err


def test_a_secret_of_an_id_that_differs_only_in_case_is_not_overwritten(
    server: Stub, home: Path
) -> None:
    _join(server, "builder")
    server.posts.clear()
    # On Windows `Builder.json` is the same file as `builder.json`.
    (home / "agents" / "Builder.json").write_bytes((home / "agents" / "builder.json").read_bytes())

    assert _join(server, "Builder") == 1

    assert server.posts == []


@pytest.mark.parametrize("agent_id", ["../x", "a/b", "a\\b", "a:b", ".hidden", ""])
def test_an_id_that_cannot_name_a_file_is_refused_before_anything(
    server: Stub, home: Path, agent_id: str
) -> None:
    assert _join(server, agent_id) == 1
    assert server.posts == []
    assert not home.exists()


def test_an_unreachable_server_saves_nothing(home: Path) -> None:
    assert kairos_agent.main(["join", "builder", "--url", "http://127.0.0.1:1"]) == 2
    assert not (home / "agents" / "builder.json").exists()


class Ran:
    argv: list[str]
    env: dict[str, str]


@pytest.fixture
def claude(monkeypatch: pytest.MonkeyPatch) -> Ran:
    ran = Ran()

    def run(argv: list[str], *, env: dict[str, str], check: bool) -> Any:
        ran.argv, ran.env = argv, env
        return type("Done", (), {"returncode": 7})()

    monkeypatch.setattr(kairos_agent.subprocess, "run", run)
    monkeypatch.setattr(kairos_agent.shutil, "which", lambda name: f"/bin/{name}")
    return ran


def test_start_runs_claude_with_the_secret(
    server: Stub, home: Path, claude: Ran, capsys: pytest.CaptureFixture[str]
) -> None:
    _join(server, "builder")
    capsys.readouterr()

    assert kairos_agent.main(["start", "builder", "--", "--model", "sonnet"]) == 7

    secret = _saved(home)["secret"]
    assert claude.argv == ["/bin/claude", "--model", "sonnet"]
    assert claude.env["KAIROS_TOKEN"] == secret
    said = capsys.readouterr()
    assert secret not in said.out + said.err


def test_start_runs_an_orchestrator_as_one(server: Stub, claude: Ran) -> None:
    _join(server, "boss", "--orchestrator")

    kairos_agent.main(["start", "boss"])

    assert claude.argv == ["/bin/claude", "--agent", "orchestrator"]


def test_start_without_a_secret_or_without_claude(
    server: Stub, monkeypatch: pytest.MonkeyPatch
) -> None:
    assert kairos_agent.main(["start", "nobody"]) == 2
    _join(server, "builder")
    monkeypatch.setattr(kairos_agent.shutil, "which", lambda name: None)
    assert kairos_agent.main(["start", "builder"]) == 2


def test_nothing_is_asked_when_the_secret_cannot_be_saved(server: Stub, home: Path) -> None:
    home.write_text("a file where the folder should be", encoding="utf-8")

    assert _join(server, "builder") == 2

    assert server.posts == []


def test_a_refusal_leaves_no_secret_behind(server: Stub, home: Path) -> None:
    server.status = 409

    assert _join(server, "builder") == 1

    assert list((home / "agents").iterdir()) == []


def test_an_accepted_secret_is_kept_when_it_cannot_take_its_name(
    server: Stub, home: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    def locked(self: Path, target: Path) -> Path:
        raise PermissionError("locked")

    monkeypatch.setattr(Path, "replace", locked)

    assert _join(server, "builder") == 2

    draft = home / "agents" / "builder.tmp"
    secret = json.loads(draft.read_text(encoding="utf-8"))["secret"]
    assert hashlib.sha256(secret.encode()).hexdigest() == server.posts[0]["token_hash"]
    said = capsys.readouterr()
    assert str(draft) in said.err
    assert secret not in said.out + said.err


def test_a_home_written_with_a_tilde_is_the_user_folder(
    server: Stub, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    for name in ("HOME", "USERPROFILE"):
        monkeypatch.setenv(name, str(tmp_path / "user"))
    monkeypatch.setenv("KAIROS_HOME", "~/keys")
    monkeypatch.chdir(tmp_path)

    assert _join(server, "builder") == 0

    assert (tmp_path / "user" / "keys" / "agents" / "builder.json").exists()
