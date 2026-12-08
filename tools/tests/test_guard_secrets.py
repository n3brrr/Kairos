"""The secrets guard: a session does not reach another agent's secret or the real board."""

import json
import subprocess
import sys
from pathlib import Path
from typing import Any

import pytest
from guard_secrets import decide

HOOK = Path(__file__).resolve().parents[1] / "hooks" / "guard_secrets.py"


def shell(command: str, tool: str = "Bash") -> dict[str, Any]:
    return {"tool_name": tool, "tool_input": {"command": command}}


def tool(name: str, **tool_input: str) -> dict[str, Any]:
    return {"tool_name": name, "tool_input": tool_input}


@pytest.fixture(autouse=True)
def no_kairos_home(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("KAIROS_HOME", raising=False)


@pytest.mark.parametrize(
    "payload",
    [
        tool("Read", file_path="C:\\Users\\x\\.kairos\\agents\\builder.json"),
        tool("Read", file_path="/home/x/.kairos/agents/builder.json"),
        tool("Edit", file_path="~/.KAIROS/agents/builder.json"),
        tool("Write", file_path="C:/Users/x/.kairos/agents/builder.json"),
        tool("Grep", pattern="kai_", path="C:/Users/x/.kairos"),
        tool("Grep", pattern="kai_", path="C:/Users/x", glob=".kairos/**"),
        tool("Glob", pattern="**/.kairos/**/*.json"),
        tool("Glob", pattern="*.json", path="C:\\Users\\x\\.kairos\\agents"),
        shell("cat ~/.kairos/agents/builder.json"),
        shell("ls -la $HOME/.kairos"),
        shell("type C:\\Users\\x\\.kairos\\agents\\builder.json", "PowerShell"),
        shell("Get-Content $env:USERPROFILE\\.kairos\\agents\\a.json", "PowerShell"),
        shell('cat "$KAIROS_HOME/agents/builder.json"'),
        shell("cat ${KAIROS_HOME}/agents/builder.json"),
        shell("gc $env:KAIROS_HOME\\agents\\a.json", "PowerShell"),
        shell("python -c \"print(open('/home/x/.kairos/agents/a.json').read())\""),
        shell("python tools/kairos_agent.py start builder"),
        shell("cd tools && python kairos_agent.py start boss -- --model haiku"),
        shell("docker compose exec kairos python -m kairos.features.agents token issue builder"),
        shell("docker compose exec -T kairos python -m kairos.features.owner set-password"),
        shell("docker compose -f compose.yaml exec kairos sh"),
        shell("docker compose run --rm kairos sh"),
        shell("docker compose cp kairos:/data/kairos.db ."),
        shell("docker-compose exec kairos sh"),
        shell("docker.exe exec -it kairos-kairos-1 sh"),
        shell("docker container exec kairos-kairos-1 sh"),
        shell("docker cp kairos-kairos-1:/data/kairos.db ."),
        shell("docker run --rm -v kairos-data:/d alpine cat /d/kairos.db"),
        shell("docker run --mount source=kairos_kairos-data,target=/d alpine ls /d"),
        shell("MSYS_NO_PATHCONV=1 docker compose exec kairos sh"),
        shell('bash -c "docker compose exec kairos sh"'),
        shell('powershell -Command "docker compose exec kairos sh"', "PowerShell"),
        shell(
            "docker compose exec kairos python -m kairos.features.history; "
            "docker compose exec kairos sh"
        ),
        shell("docker compose exec kairos python -m kairos.features.history.__main__ x"),
        shell("docker run --rm --volumes-from kairos-kairos-1 alpine tar cf - /data"),
        shell("docker run --volumes-from=kairos-kairos-1 alpine ls /data"),
        shell("git -C ../x show HEAD && cat ~/.kairos/agents/a.json"),
    ],
)
def test_refused(payload: dict[str, Any]) -> None:
    assert decide(payload)


@pytest.mark.parametrize(
    "payload",
    [
        tool("Read", file_path="D:/Kairos/backend/src/kairos/domain/access.py"),
        tool("Read", file_path="D:/Kairos/.mcp.json"),
        tool("Edit", file_path="D:/Kairos/tools/kairos_agent.py"),
        tool("Grep", pattern="\\.kairos", path="D:/Kairos/docs"),
        tool("Glob", pattern="**/kairos.db"),
        shell("python tools/kairos_agent.py join builder --projects kairos"),
        shell("KAIROS_HOME=/tmp/scratch python tools/kairos_agent.py join a1"),
        shell('$env:KAIROS_HOME = "C:/scratch"', "PowerShell"),
        shell("docker compose up -d --wait --build"),
        shell("docker compose down"),
        shell("docker compose ps"),
        shell("docker compose logs kairos"),
        shell("docker compose build"),
        shell("docker volume ls"),
        shell("docker volume inspect kairos_kairos-data"),
        shell("docker compose exec kairos python -m kairos.features.history"),
        shell("docker compose exec -T kairos python -m kairos.features.history"),
        shell("docker exec kairos-kairos-1 python -m kairos.features.history"),
        shell("docker exec postgres psql"),
        shell("docker compose exec kairos python -m kairos.features.history 2>&1 | tail -3"),
        shell("uv run python -m kairos.features.history --data-dir ./scratch"),
        shell("ls backend/src/kairos/ && ls data/kairos.db"),
        shell('git commit -m "docs: say where ~/.kairos/ lives"'),
        shell("git grep -n '\\.kairos/' docs"),
        shell('gh pr create --title t --body "secrets stay in ~/.kairos/"'),
        {"tool_name": "Bash"},
        {"tool_name": "Read", "tool_input": {"file_path": 3}},
        {},
        shell("git -C ../Kairos-wt/x commit -m 'docs: note ~/.kairos/ guard'"),
        shell("git -c user.name=x --no-pager grep '.kairos/' docs"),
        shell("docker compose exec kairos python -m kairos.features.history --data-dir /data"),
        shell("docker run --rm --volumes-from other-db alpine ls /data"),
    ],
)
def test_allowed(payload: dict[str, Any]) -> None:
    assert decide(payload) is None


def test_a_moved_home_is_guarded_too(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    monkeypatch.setenv("KAIROS_HOME", str(tmp_path / "keys"))

    assert decide(tool("Read", file_path=str(tmp_path / "keys" / "agents" / "a.json")))
    assert decide(shell(f"cat {tmp_path / 'keys'}/agents/a.json"))
    assert decide(tool("Read", file_path=str(tmp_path / "keys-notes.txt"))) is None


def run(stdin: str) -> subprocess.CompletedProcess[str]:
    return subprocess.run(
        [sys.executable, str(HOOK)], input=stdin, capture_output=True, text=True, check=False
    )


def test_the_hook_exits_2_with_the_reason() -> None:
    result = run(json.dumps(shell("cat ~/.kairos/agents/a.json")))
    assert result.returncode == 2
    assert "Blocked by project guard:" in result.stderr


@pytest.mark.parametrize("stdin", ["", "not json", "[1]"])
def test_unreadable_input_never_breaks_the_session(stdin: str) -> None:
    assert run(stdin).returncode == 0
