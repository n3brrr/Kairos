"""Text that only mentions the folder or a command is not refused; acting on it still is."""

from typing import Any

import pytest
from guard_secrets import decide

NOTE = "secrets live in ~/.kairos/agents; run python tools/kairos_agent.py start ID"


def shell(command: str) -> dict[str, Any]:
    return {"tool_name": "Bash", "tool_input": {"command": command}}


@pytest.fixture(autouse=True)
def no_kairos_home(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("KAIROS_HOME", raising=False)


@pytest.mark.parametrize(
    "command",
    [
        f'echo "{NOTE}"',
        f"printf '%s' '{NOTE}' > notes.md",
        f'Write-Host "{NOTE}"',
        "grep -rn '.kairos' docs",
        "rg -n '~/.kairos' docs CLAUDE.md",
        "grep -e '.kairos/' -r docs",
        "git log --grep .kairos --oneline",
        "git diff -- docs | grep 'kairos_agent.py start'",
        "python tools/kairos_agent.py start --help",
        f"cat > docs/note.md <<'EOF'\n{NOTE}\ndocker compose exec kairos sh\nEOF",
        f"python - <<'PY'\ntext = '{NOTE}'\nPY\npython tools/check.py",
        f"$body = @'\n{NOTE}\n'@",
        "python -c \"print('run kairos_agent.py start')\"",
    ],
)
def test_a_mention_is_allowed(command: str) -> None:
    assert decide(shell(command)) is None


@pytest.mark.parametrize(
    "command",
    [
        "grep -r kai_ ~/.kairos",
        "rg -e kai_ ~/.kairos/agents",
        "echo x > ~/.kairos/agents/a.json",
        'echo "$(cat ~/.kairos/agents/a.json)"',
        "bash <<'EOF'\ncat ~/.kairos/agents/a.json\nEOF",
        "cat <<'EOF' | sh\ndocker compose exec kairos sh\nEOF",
        "cat > n.md <<'EOF'\ntext\nEOF\ncat ~/.kairos/agents/a.json",
        "cat <<'EOF'\nnever closed\ncat ~/.kairos/agents/a.json",
        "uv run --project backend python tools/kairos_agent.py start builder",
        "./tools/kairos_agent.py start builder",
        "py -3 tools/kairos_agent.py start builder",
    ],
)
def test_acting_on_it_is_still_refused(command: str) -> None:
    assert decide(shell(command))
