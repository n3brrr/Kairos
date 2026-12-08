"""Ask Kairos for a profile, then start Claude Code as that agent (ADR-0009).

    python tools/kairos_agent.py join ID [--orchestrator] [--types a,b] [--projects x,y]
    python tools/kairos_agent.py start ID [-- CLAUDE_ARGS]

`join` makes a secret, sends only its hash and keeps the secret in `<home>/agents/ID.json`
(`KAIROS_HOME`, default `~/.kairos`). It grants nothing until the owner approves it in the app.
The secret is never printed. Standard library only.

Exit `0` done, `1` refused, `2` the server, the secret file or `claude` is not there.
"""

import argparse
import hashlib
import json
import os
import re
import secrets
import shutil
import subprocess
import sys
import urllib.error
import urllib.request
from collections.abc import Sequence
from pathlib import Path

DEFAULT_URL = "http://127.0.0.1:8000"
DEFAULT_TYPES = "bug,feature,chore,research"
# The server's identifier rule without `:`, which Windows does not allow in a file name.
_AGENT_ID = re.compile(r"[A-Za-z0-9][A-Za-z0-9._-]{0,127}")


def _secret_file(agent_id: str) -> Path:
    home = os.environ.get("KAIROS_HOME") or Path.home() / ".kairos"
    return Path(home).expanduser() / "agents" / f"{agent_id}.json"


def _read(path: Path) -> dict[str, str] | None:
    try:
        found = json.loads(path.read_text(encoding="utf-8"))
        return {key: str(found[key]) for key in ("id", "secret", "kind", "url")}
    except (OSError, ValueError, KeyError, TypeError):
        return None


def _write(draft: Path, content: dict[str, str]) -> None:
    """A new file, readable by the owner only where the system has file modes."""
    draft.parent.mkdir(parents=True, exist_ok=True)
    draft.unlink(missing_ok=True)
    with os.fdopen(os.open(draft, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), "w") as file:
        json.dump(content, file)


def _words(value: str) -> list[str]:
    return [word.strip() for word in value.split(",") if word.strip()]


def _refused(message: str, code: int = 1) -> int:
    print(message, file=sys.stderr)
    return code


def _post(url: str, body: dict[str, object]) -> str:
    request = urllib.request.Request(
        f"{url}/api/access-requests",
        data=json.dumps(body).encode(),
        headers={"Content-Type": "application/json"},
    )
    # No proxy: Kairos is on this machine.
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    with opener.open(request, timeout=10) as response:
        return response.read().decode()


def join(args: argparse.Namespace) -> int:
    agent_id: str = args.id
    url: str = args.url.rstrip("/")
    if not _AGENT_ID.fullmatch(agent_id):
        return _refused("An agent id is letters, digits and `._-`, starting with one of the first.")
    path = _secret_file(agent_id)
    if path.exists():
        # Another server's secret, or another id's file, is not ours to replace.
        old = _read(path)
        if old is None or old["id"] != agent_id or old["url"] != url:
            held = f"{old['id']} at {old['url']}" if old else "something this cannot read"
            return _refused(f"{path} already holds {held}. Move it away first.")
    kind = "orchestrator" if args.orchestrator else "agent"
    secret = f"kai_{secrets.token_urlsafe(32)}"
    body: dict[str, object] = {
        "agent_id": agent_id,
        "kind": kind,
        "task_types": _words(args.types),
        "project_ids": _words(args.projects),
        "token_hash": hashlib.sha256(secret.encode()).hexdigest(),
    }
    # Saved before it is asked for: a request whose secret was lost could still be approved.
    draft = path.with_suffix(".tmp")
    try:
        _write(draft, {"id": agent_id, "secret": secret, "kind": kind, "url": url})
    except OSError as failure:
        return _refused(f"Cannot save the secret, so nothing was asked: {failure}", 2)
    accepted = False
    try:
        code = str(json.loads(_post(url, body))["code"])
        accepted = True
    except urllib.error.HTTPError as refusal:
        try:
            message = str(json.loads(refusal.read())["message"])
        except (ValueError, KeyError, TypeError):
            message = f"HTTP {refusal.code}"
        return _refused(f"Refused: {message}")
    except (urllib.error.URLError, OSError) as failure:
        return _refused(f"Cannot reach Kairos at {url}: {failure}", 2)
    except (ValueError, KeyError, TypeError):
        return _refused(f"{url} did not answer like Kairos.")
    finally:
        if not accepted:
            draft.unlink(missing_ok=True)
    try:
        draft.replace(path)
    except OSError as failure:
        return _refused(f"Sent (code {code}), but rename {draft} to {path.name}: {failure}", 2)
    print(f"Request sent. Code: {code}")
    print("Approve it in Kairos within an hour (the card shows the same code), then run:")
    print(f"  python tools/kairos_agent.py start {agent_id}")
    return 0


def start(args: argparse.Namespace) -> int:
    saved = _read(_secret_file(args.id)) if _AGENT_ID.fullmatch(args.id) else None
    if saved is None or saved["id"] != args.id:
        return _refused(f"No secret for {args.id}: ask to join first.", 2)
    claude = shutil.which("claude")
    if claude is None:
        return _refused("`claude` is not on the PATH.", 2)
    role = ["--agent", "orchestrator"] if saved["kind"] == "orchestrator" else []
    extra = args.args[1:] if args.args[:1] == ["--"] else args.args
    env = {**os.environ, "KAIROS_TOKEN": saved["secret"]}
    return subprocess.run([claude, *role, *extra], env=env, check=False).returncode


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Join Kairos and start an agent session.")
    commands = parser.add_subparsers(required=True)
    asking = commands.add_parser("join", help="ask the owner for a profile")
    asking.add_argument("id")
    asking.add_argument("--orchestrator", action="store_true")
    asking.add_argument("--types", default=DEFAULT_TYPES)
    asking.add_argument("--projects", default="")
    asking.add_argument("--url", default=DEFAULT_URL)
    asking.set_defaults(run=join)
    starting = commands.add_parser("start", help="run Claude Code as an approved agent")
    starting.add_argument("id")
    starting.add_argument("args", nargs=argparse.REMAINDER, help="passed to claude")
    starting.set_defaults(run=start)
    args = parser.parse_args(argv)
    return args.run(args)


if __name__ == "__main__":
    raise SystemExit(main())
