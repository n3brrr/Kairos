"""The single e2e command: isolated from the real board, honest exit codes, nothing left running."""

import json
import sys
import time
from pathlib import Path
from types import SimpleNamespace

import pytest
from e2e import DemoError, demo_env, free_ports, main, require_browser, server, wait_ready


def test_the_ports_are_different():
    assert len(set(free_ports(5))) == 5


def test_no_kairos_setting_of_the_caller_reaches_the_demo(tmp_path: Path):
    caller = {
        "PATH": "/bin",
        "KAIROS_DATA_DIR": "/data",
        "KAIROS_TOKEN": "secret",
        "BASE_URL": "http://localhost:8000",
        "DEMO_PASSWORD": "another",
    }
    env = demo_env(caller, tmp_path, 1111, 2222)
    assert env["PATH"] == "/bin"
    assert env["KAIROS_DATA_DIR"] == str(tmp_path)
    assert env["KAIROS_API_TARGET"] == "http://127.0.0.1:1111"
    assert env["BASE_URL"] == "http://127.0.0.1:2222"
    assert json.loads(env["KAIROS_ALLOWED_ORIGINS"]) == ["http://127.0.0.1:2222"]
    assert "KAIROS_TOKEN" not in env
    assert "DEMO_PASSWORD" not in env


def test_a_missing_browser_says_how_to_install_it(tmp_path: Path):
    with pytest.raises(DemoError, match="playwright install chromium"):
        require_browser(tmp_path, runner=lambda *_, **__: SimpleNamespace(returncode=1))
    require_browser(tmp_path, runner=lambda *_, **__: SimpleNamespace(returncode=0))


def test_a_server_that_stops_is_reported_at_once():
    stopped = SimpleNamespace(poll=lambda: 3, returncode=3)
    with pytest.raises(DemoError, match="backend server stopped with exit code 3"):
        wait_ready("backend", "http://x", stopped, answers=lambda _: False)


def test_a_server_that_never_answers_times_out():
    running = SimpleNamespace(poll=lambda: None)
    with pytest.raises(DemoError, match="did not answer"):
        wait_ready("backend", "http://x", running, timeout=0.01, answers=lambda _: False)


def test_the_children_of_a_server_stop_with_it(tmp_path: Path):
    beat = tmp_path / "beat"
    child = (
        "import pathlib, sys, time\n"
        "while True:\n"
        "    pathlib.Path(sys.argv[1]).write_text(str(time.time()))\n"
        "    time.sleep(0.02)\n"
    )
    parent = "import subprocess, sys; subprocess.run([sys.executable, '-c', *sys.argv[1:]])"
    argv = [sys.executable, "-c", parent, child, str(beat)]
    with server(argv, tmp_path, None, tmp_path / "x.log"):  # type: ignore[arg-type]
        deadline = time.monotonic() + 10
        while not beat.exists() and time.monotonic() < deadline:
            time.sleep(0.02)
        assert beat.exists()
    time.sleep(0.2)
    last = beat.stat().st_mtime_ns
    time.sleep(0.3)
    assert beat.stat().st_mtime_ns == last


@pytest.mark.parametrize("code", [0, 1])
def test_the_exit_code_is_the_one_of_the_scenarios(code: int):
    assert main(lambda _root, _scratch: code) == code


def test_a_demo_that_does_not_start_exits_two_and_shows_the_logs(
    capsys: pytest.CaptureFixture[str],
):
    def broken(_root: Path, scratch: Path) -> int:
        (scratch / "backend.log").write_text("port in use")
        raise DemoError("the backend server stopped")

    assert main(broken) == 2
    shown = capsys.readouterr().err
    assert "port in use" in shown
    assert "NOT RUN, the backend server stopped" in shown
