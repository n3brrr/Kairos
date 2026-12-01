"""The one-time local command that creates the owner: `python -m kairos.features.owner create`.

The password is asked for twice with no echo, never read from an argument or an environment
variable, and never printed. Run it inside the container:
`docker compose exec kairos python -m kairos.features.owner create`.
"""

import argparse
import getpass
import sys
from collections.abc import Callable, Sequence
from pathlib import Path

from kairos.adapters.db.engine import make_engine
from kairos.adapters.db.migrate import upgrade
from kairos.adapters.runtime import system_clock, uuid_ids
from kairos.config import Settings
from kairos.domain.decision import Rejected
from kairos.features.auth.hasher import PasswordHasher
from kairos.features.auth.service import AuthService


def _ask_twice(prompt: Callable[[str], str]) -> str | None:
    first = prompt("New password: ")
    if prompt("Repeat the password: ") != first:
        print("The passwords do not match.", file=sys.stderr)
        return None
    return first


def main(
    argv: Sequence[str] | None = None,
    *,
    prompt: Callable[[str], str] = getpass.getpass,
    hasher: PasswordHasher | None = None,
) -> int:
    """0 done, 1 refused (see the message), 2 no data folder."""
    common = argparse.ArgumentParser(add_help=False)
    common.add_argument("--data-dir", type=Path, default=None, help="folder holding kairos.db")
    parser = argparse.ArgumentParser(
        prog="python -m kairos.features.owner", description="Manage the Kairos owner account."
    )
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("create", parents=[common], help="create the owner (once)")
    commands.add_parser("set-password", parents=[common], help="change the password")
    args = parser.parse_args(argv)

    settings = Settings(data_dir=args.data_dir) if args.data_dir is not None else Settings()
    if not settings.data_dir.is_dir():
        print(f"No data folder at {settings.data_dir}", file=sys.stderr)
        return 2
    engine = make_engine(settings.database_path)
    try:
        upgrade(engine)
        service = AuthService(engine, system_clock, uuid_ids, hasher or PasswordHasher())
        exists = service.owner_exists()
        if args.command == "create" and exists:
            print(
                "The owner already exists. Use set-password to change the password.",
                file=sys.stderr,
            )
            return 1
        if args.command == "set-password" and not exists:
            print("There is no owner yet. Run create first.", file=sys.stderr)
            return 1
        try:
            password = _ask_twice(prompt)
        except (EOFError, KeyboardInterrupt):
            print("Cancelled.", file=sys.stderr)
            return 1
        if password is None:
            return 1
        result = (
            service.create_owner(password)
            if args.command == "create"
            else service.set_password(password)
        )
        if isinstance(result, Rejected):
            print(result.message, file=sys.stderr)
            return 1
        done = "Owner created" if args.command == "create" else "Password changed, sessions ended"
        print(f"{done} ({settings.database_path}).")
        return 0
    finally:
        engine.dispose()
