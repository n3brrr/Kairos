"""PreToolUse hook: keeps a session away from other agents' secrets and from the real board.

Applies to every session, subagent or not (ADR-0010). It refuses:

- file tools and shell commands that reach `~/.kairos/` (or `KAIROS_HOME`), where `join` keeps
  each agent's secret;
- `kairos_agent.py start`, which would run Claude with such a secret;
- getting into the Kairos container or mounting its data volume, where tokens are issued and the
  owner's password is set. Verifying the event chain only reads, so it stays allowed.

It stops a session that lost track of what it may touch, not one that sets out to get through: a
path or a command built at run time passes. Denying prints the reason to stderr and exits 2;
anything else, unreadable input included, exits 0: the guard never breaks a session.
"""

import json
import os
import re
import sys
from typing import Any

from guard_bash import _segments, _words  # pyright: ignore[reportPrivateUsage]

_SECRETS = "another agent's secret lives there: only the owner opens it"
_START = "`start` runs Claude with an agent's secret: the owner runs it in their own terminal"
_CONTAINER = "the Kairos container holds the real board: the owner runs this in their own terminal"

_FOLDER = re.compile(r"(?<!\w)\.kairos(?![\w.-])", re.IGNORECASE)
# A use of the variable (`$X`, `${X}`, `%X%`, `$env:X`), not an assignment to it.
_VARIABLE = re.compile(r"(?:\$\{?|\$env:|%)KAIROS_HOME(?![\w])(?!\s*=)", re.IGNORECASE)
_START_COMMAND = re.compile(r"kairos_agent(?:\.py)?\s+start\b")
_SHELLS = {"bash", "sh", "zsh", "pwsh", "powershell", "cmd"}
_DOCKER_VALUE_OPTIONS = {"-H", "--host", "--context", "--config", "-l", "--log-level"}
_COMPOSE_VALUE_OPTIONS = {
    "-f",
    "--file",
    "-p",
    "--project-name",
    "--project-directory",
    "--profile",
    "--env-file",
    "--ansi",
    "--progress",
    "--parallel",
}
_EXEC_VALUE_OPTIONS = {"-e", "--env", "-u", "--user", "-w", "--workdir", "--env-file", "--index"}
_GIT_VALUE_OPTIONS = {"-C", "-c", "--git-dir", "--work-tree"}
_HISTORY = ["python", "-m", "kairos.features.history"]


def _slashes(text: str) -> str:
    """Windows separators as `/`, leaving an escaped quote as it was."""
    return re.sub(r"\\(?![\"'])", "/", text)


def _home() -> str | None:
    home = os.environ.get("KAIROS_HOME")
    return _slashes(os.path.expanduser(home)).rstrip("/").lower() if home else None


def _reaches_secrets(text: str) -> bool:
    if _FOLDER.search(text):
        return True
    home = _home()
    return bool(home) and re.search(rf"{re.escape(home)}(?![\w.-])", text.lower()) is not None


def _after_options(args: list[str], with_value: set[str]) -> list[str]:
    index = 0
    while index < len(args) and args[index].startswith("-"):
        index += 2 if args[index] in with_value else 1
    return args[index:]


def _only_verifies(args: list[str]) -> bool:
    """Whether `exec` options, container and command are the read-only chain check."""
    command = _after_options(args, _EXEC_VALUE_OPTIONS)[1:]
    for index, word in enumerate(command):
        if ">" in word or "<" in word:  # a redirection ends the command
            command = command[:index]
            break
    options = command[len(_HISTORY) :]
    return command[: len(_HISTORY)] == _HISTORY and (
        not options or (len(options) == 2 and options[0] == "--data-dir")
    )


def _check_docker(args: list[str], compose: bool) -> str | None:
    if not compose:
        args = _after_options(args, _DOCKER_VALUE_OPTIONS)
        if args[:1] == ["compose"]:
            compose, args = True, args[1:]
    if compose:
        args = _after_options(args, _COMPOSE_VALUE_OPTIONS)
    elif args[:1] == ["container"]:
        args = args[1:]
    if not args:
        return None
    sub, rest = args[0], args[1:]
    if sub == "volume":
        return None  # removing one is `guard_bash`'s rule; listing one reads no data
    borrows = any(word.startswith("--volumes-from") for word in rest)
    if any("kairos-data" in word for word in rest) or (
        borrows and any("kairos" in word for word in rest)
    ):
        return _CONTAINER
    if sub not in ("exec", "cp", "run"):
        return None
    # In this repo every compose service is Kairos; plain docker may be about anything.
    if not compose and (sub == "run" or not any("kairos" in word for word in rest)):
        return None
    if sub == "exec" and _only_verifies(rest):
        return None
    return _CONTAINER


def _check_shell(command: str, depth: int = 0) -> str | None:
    for segment in _segments(_slashes(command.replace("\\\n", " "))):
        words = _words(segment)
        if not words:
            continue
        program = words[0].rsplit("/", 1)[-1].lower().removesuffix(".exe")
        rest = words[1:]
        # Text about the folder, not a way into it.
        sub = _after_options(rest, _GIT_VALUE_OPTIONS)[:1]
        if (program == "git" and sub in (["commit"], ["grep"])) or (
            program == "gh" and rest[:1] in (["pr"], ["issue"])
        ):
            continue
        text = " ".join(segment)
        if _START_COMMAND.search(text):
            return _START
        if _VARIABLE.search(text) or _reaches_secrets(text):
            return _SECRETS
        reason: str | None = None
        if program == "docker":
            reason = _check_docker(rest, compose=False)
        elif program == "docker-compose":
            reason = _check_docker(rest, compose=True)
        elif program in _SHELLS and depth < 2:
            for word in rest:
                if " " in word:
                    reason = reason or _check_shell(word, depth + 1)
        if reason:
            return reason
    return None


def decide(payload: dict[str, Any]) -> str | None:
    """Return why this call must be denied, or None if it may run."""
    tool = payload.get("tool_name")
    tool_input = payload.get("tool_input")
    if not isinstance(tool_input, dict):
        return None
    given: dict[str, Any] = tool_input  # pyright: ignore[reportUnknownVariableType]
    if tool in ("Bash", "PowerShell"):
        command = given.get("command")
        return _check_shell(command) if isinstance(command, str) else None
    # Grep's `pattern` is what to look for, not where; Glob's is a path.
    keys = {
        "Read": ("file_path",),
        "Edit": ("file_path",),
        "Write": ("file_path",),
        "Grep": ("path", "glob"),
        "Glob": ("path", "pattern"),
    }.get(str(tool), ())
    for key in keys:
        value = given.get(key)
        if isinstance(value, str) and _reaches_secrets(_slashes(value)):
            return _SECRETS
    return None


def main() -> int:
    try:
        payload = json.load(sys.stdin)
    except ValueError:
        return 0
    if not isinstance(payload, dict):
        return 0
    reason = decide(payload)  # pyright: ignore[reportUnknownArgumentType]
    if reason:
        print(f"Blocked by project guard: {reason}", file=sys.stderr)
        return 2
    return 0


if __name__ == "__main__":
    sys.exit(main())
