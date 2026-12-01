"""The owner's local command for agent tokens: `python -m kairos.features.agents token ...`.

`token issue AGENT_ID [--via NAME]` prints the secret **once**; `token revoke TOKEN_ID` ends a
token; `token list` shows handles, never secrets. It acts as the owner through the same use cases
as everything else (golden rule 1). Run it inside the container:
`docker compose exec kairos python -m kairos.features.agents token issue <agent-id>`.
"""

import argparse
import sys
from collections.abc import Sequence
from pathlib import Path

from kairos.adapters.db.engine import make_engine
from kairos.adapters.db.migrate import upgrade
from kairos.adapters.runtime import system_clock, uuid_ids
from kairos.config import Settings
from kairos.domain.decision import Rejected
from kairos.domain.tokens import AgentToken
from kairos.features.auth.service import OWNER_ACTOR
from kairos.features.tokens.service import Issued, TokenService


def _state(token: AgentToken) -> str:
    return "revoked" if token.revoked_at is not None else "active"


def _line(token: AgentToken) -> str:
    via = token.via or "-"
    used = token.last_used_at.isoformat() if token.last_used_at is not None else "never"
    return (
        f"{token.id}  agent={token.agent_id}  via={via}  {_state(token)}  "
        f"created={token.created_at.isoformat()}  last used={used}"
    )


def main(argv: Sequence[str] | None = None) -> int:
    """0 done, 1 refused (see the message), 2 no data folder."""
    common = argparse.ArgumentParser(add_help=False)
    common.add_argument("--data-dir", type=Path, default=None, help="folder holding kairos.db")
    parser = argparse.ArgumentParser(
        prog="python -m kairos.features.agents", description="Manage Kairos agent tokens."
    )
    groups = parser.add_subparsers(dest="group", required=True)
    commands = groups.add_parser("token", help="issue, revoke and list tokens").add_subparsers(
        dest="command", required=True
    )
    issue = commands.add_parser("issue", parents=[common], help="issue a token (shown once)")
    issue.add_argument("agent_id")
    issue.add_argument("--via", default=None, help="the subagent this token speaks for")
    revoke = commands.add_parser("revoke", parents=[common], help="revoke a token")
    revoke.add_argument("token_id")
    commands.add_parser("list", parents=[common], help="list tokens (never the secrets)")
    args = parser.parse_args(argv)

    settings = Settings(data_dir=args.data_dir) if args.data_dir is not None else Settings()
    if not settings.data_dir.is_dir():
        print(f"No data folder at {settings.data_dir}", file=sys.stderr)
        return 2
    engine = make_engine(settings.database_path)
    try:
        upgrade(engine)
        service = TokenService(engine, system_clock, uuid_ids)
        if args.command == "issue":
            issued = service.issue(OWNER_ACTOR, args.agent_id, args.via)
            if isinstance(issued, Rejected):
                print(issued.message, file=sys.stderr)
                return 1
            _print_issued(issued)
            return 0
        if args.command == "revoke":
            revoked = service.revoke(OWNER_ACTOR, args.token_id)
            if isinstance(revoked, Rejected):
                print(revoked.message, file=sys.stderr)
                return 1
            print(f"Token {revoked.id} revoked.")
            return 0
        listed = service.list_tokens(OWNER_ACTOR)
        if isinstance(listed, Rejected):
            print(listed.message, file=sys.stderr)
            return 1
        for token in listed:
            print(_line(token))
        return 0
    finally:
        engine.dispose()


def _print_issued(issued: Issued) -> None:
    target = issued.agent_id + (f" (subagent {issued.via})" if issued.via else "")
    print(f"Token {issued.token_id} for {target}:")
    print(issued.secret)
    print("It cannot be shown again. Put it in the KAIROS_TOKEN environment variable.")
