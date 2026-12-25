"""Single end-to-end command: seed a demo, start both servers, run `pnpm e2e`, stop everything.

Run: `python tools/e2e.py` (standard library only). The demo lives in a new temporary folder and
on free ports, so it never touches the real container, its data or another demo.
Screenshots stay in `frontend/e2e/out/`. Exit `0` passed, `1` a scenario failed, `2` the demo did
not start (the server logs are printed).
"""

import json
import os
import shutil
import signal
import socket
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request
from collections.abc import Callable, Iterator, Mapping
from contextlib import contextmanager, suppress
from pathlib import Path
from typing import Any

HOST = "127.0.0.1"
START_TIMEOUT = 60.0
WINDOWS = sys.platform == "win32"


# Asks the installed Playwright for its browser: an update of the package needs a newer one.
_BROWSER_PROBE = (
    "import { existsSync } from 'node:fs'; import { chromium } from 'playwright';"
    "process.exit(existsSync(chromium.executablePath()) ? 0 : 1)"
)


class DemoError(Exception):
    """The demo could not be prepared, so no scenario ran."""


def _exe(name: str) -> str:
    """Resolve an executable so `pnpm.cmd` works on Windows; fall back to the bare name."""
    return shutil.which(name) or name


def free_ports(count: int) -> list[int]:
    """Different free ports: every socket stays open until all of them have a number."""
    sockets = [socket.socket() for _ in range(count)]
    try:
        for sock in sockets:
            sock.bind((HOST, 0))
        return [sock.getsockname()[1] for sock in sockets]
    finally:
        for sock in sockets:
            sock.close()


def demo_env(base: Mapping[str, str], data_dir: Path, api_port: int, web_port: int) -> dict:
    """The environment of every child: no `KAIROS_*` of the caller's gets through."""
    web = f"http://{HOST}:{web_port}"
    env = {key: value for key, value in base.items() if not key.upper().startswith("KAIROS_")}
    env.pop("DEMO_PASSWORD", None)  # the seed's password is the scenarios' default
    return env | {
        "KAIROS_DATA_DIR": str(data_dir),
        "KAIROS_ALLOWED_ORIGINS": json.dumps([web]),
        "KAIROS_API_TARGET": f"http://{HOST}:{api_port}",
        "BASE_URL": web,
    }


def _answers(url: str) -> bool:
    try:
        with urllib.request.urlopen(url, timeout=2) as response:
            return response.status == 200
    except (urllib.error.URLError, OSError):
        return False


def wait_ready(
    name: str,
    url: str,
    process: Any,
    *,
    timeout: float = START_TIMEOUT,
    answers: Callable[[str], bool] = _answers,
) -> None:
    """Return when `url` answers; raise if the server stops or takes too long."""
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        if process.poll() is not None:
            raise DemoError(f"the {name} server stopped with exit code {process.returncode}")
        if answers(url):
            return
        time.sleep(0.2)
    raise DemoError(f"the {name} server did not answer at {url} in {timeout:.0f} s")


def stop_tree(process: subprocess.Popen) -> None:
    """Stop a server and its children (`uv` and `pnpm` start the real server as a child)."""
    if WINDOWS:
        subprocess.run(["taskkill", "/T", "/F", "/PID", str(process.pid)], capture_output=True)
    else:
        with suppress(ProcessLookupError):
            os.killpg(process.pid, signal.SIGKILL)
    process.wait(timeout=10)


@contextmanager
def server(argv: list[str], cwd: Path, env: dict, log: Path) -> Iterator[subprocess.Popen]:
    with log.open("wb") as output:
        process = subprocess.Popen(
            argv,
            cwd=cwd,
            env=env,
            stdin=subprocess.DEVNULL,
            stdout=output,
            stderr=subprocess.STDOUT,
            start_new_session=not WINDOWS,
        )
        try:
            yield process
        finally:
            stop_tree(process)


def require_browser(frontend: Path, runner: Callable[..., Any] = subprocess.run) -> None:
    probe = [_exe("node"), "--input-type=module", "-e", _BROWSER_PROBE]
    if runner(probe, cwd=frontend, capture_output=True).returncode != 0:
        raise DemoError(
            "Playwright or its browser is missing: in frontend/, run `pnpm install` and "
            "`pnpm exec playwright install chromium`"
        )


def run(root: Path, scratch: Path) -> int:
    backend, frontend = root / "backend", root / "frontend"
    require_browser(frontend)
    uv, pnpm = _exe("uv"), _exe("pnpm")
    api_port, web_port = free_ports(2)
    env = demo_env(os.environ, scratch / "data", api_port, web_port)
    api_url, web_url = env["KAIROS_API_TARGET"], env["BASE_URL"]

    seed = [uv, "run", "python", "../tools/demo/seed.py", "--data-dir", env["KAIROS_DATA_DIR"]]
    if subprocess.run(seed, cwd=backend, env=env).returncode != 0:
        raise DemoError("the demo seed failed")

    app = ["uvicorn", "kairos.main:create_app", "--factory", "--host", HOST]
    api = [uv, "run", *app, "--port", str(api_port)]
    web = [pnpm, "exec", "vite", "--host", HOST, "--port", str(web_port), "--strictPort"]
    with (
        server(api, backend, env, scratch / "backend.log") as api_process,
        server(web, frontend, env, scratch / "frontend.log") as web_process,
    ):
        wait_ready("backend", f"{api_url}/api/health", api_process)
        wait_ready("frontend", f"{web_url}/api/health", web_process)
        print(f"Demo ready at {web_url}", flush=True)
        return 1 if subprocess.run([pnpm, "e2e"], cwd=frontend, env=env).returncode else 0


def main(runner: Callable[[Path, Path], int] = run) -> int:
    root = Path(__file__).resolve().parent.parent
    # Windows may hold a log for a moment after its server ends: a leftover is not a failure.
    with tempfile.TemporaryDirectory(prefix="kairos-e2e-", ignore_cleanup_errors=True) as folder:
        scratch = Path(folder)
        try:
            code = runner(root, scratch)
        except DemoError as error:
            for log in sorted(scratch.glob("*.log")):
                print(f"--- {log.name}\n{log.read_text('utf-8', 'replace')}", file=sys.stderr)
            print(f"e2e: NOT RUN, {error}", file=sys.stderr)
            return 2
    print(f"e2e: {'OK' if code == 0 else 'FAILED'} (screenshots in frontend/e2e/out/)")
    return code


if __name__ == "__main__":
    sys.exit(main())
