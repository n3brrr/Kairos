"""How a use case's answer reaches an agent: a refusal becomes a readable tool error.

The text of the error is the same `Problem` JSON REST answers with (code, message, gates), so an
agent reads exactly why a gate failed. Which tools an actor is shown is a convenience only: the
domain is what refuses (golden rule 1).
"""

from collections.abc import Iterable
from typing import NoReturn

from mcp.server.mcpserver.exceptions import ToolError

from kairos.adapters.http.errors import problem_of
from kairos.domain.actor import Actor, ActorKind, effective_kind
from kairos.domain.decision import Rejected

ORCHESTRATOR_PREFIX = "orchestrator_"


def refuse(rejected: Rejected) -> NoReturn:
    """End the tool call with the refusal as its error."""
    raise ToolError(problem_of(rejected).model_dump_json())


def unwrap[T](result: T | Rejected) -> T:
    """The use case's value, or end the tool call with its refusal."""
    if isinstance(result, Rejected):
        refuse(result)
    return result


def visible_tools(actor: Actor, names: Iterable[str]) -> list[str]:
    """The tools shown to `actor`: `orchestrator_*` only to the orchestrator session itself."""
    sees_orchestrator_tools = effective_kind(actor) is ActorKind.ORCHESTRATOR
    return [
        name
        for name in names
        if sees_orchestrator_tools or not name.startswith(ORCHESTRATOR_PREFIX)
    ]
