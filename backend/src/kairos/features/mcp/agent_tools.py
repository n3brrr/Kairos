"""The tools every agent has: read its context and its tasks (design §8).

A tool is a thin translation: it takes the caller's `Actor` from the door (`current_actor`),
calls the use case or the query, and answers with the REST response models. No permission lives
here; a task the actor may not see answers exactly like one that does not exist.
"""

from collections.abc import Callable

from mcp.server.mcpserver import MCPServer
from pydantic import BaseModel

from kairos.adapters.http.edges import Identifier
from kairos.domain.actor import ActorKind
from kairos.domain.status import Status
from kairos.features.mcp.auth import current_actor
from kairos.features.mcp.results import unwrap
from kairos.features.mcp.services import McpServices
from kairos.features.registry.api import AgentResponse, agent_response
from kairos.features.tasks.api import TaskResponse, task_response


class IdentityResponse(BaseModel):
    """Who the server says is calling: built from the stored token and profile, not the client."""

    id: str
    kind: ActorKind
    via: str | None


class ContextResponse(BaseModel):
    identity: IdentityResponse
    profile: AgentResponse | None
    tasks: list[TaskResponse]
    in_progress: str | None


def register_agent_tools(server: MCPServer, services: Callable[[], McpServices]) -> None:
    @server.tool()
    def get_context() -> ContextResponse:
        """Who you are, your profile, the tasks assigned to you and the one in progress.

        A task in review is waiting for the owner's decision."""
        actor, s = current_actor.get(), services()
        profiles = [p for p in s.registry_queries.list_agents(actor) if p.id == actor.id]
        mine = s.queries.list_tasks(actor, assignee=actor.id)
        running = [t.id for t in mine if t.status is Status.IN_PROGRESS]
        return ContextResponse(
            identity=IdentityResponse(id=actor.id, kind=actor.kind, via=actor.via),
            profile=agent_response(profiles[0]) if profiles else None,
            tasks=[task_response(t) for t in mine],
            in_progress=running[0] if running else None,
        )

    @server.tool()
    def list_my_tasks(status: Status | None = None) -> list[TaskResponse]:
        """The tasks assigned to you, optionally only those in one status."""
        actor = current_actor.get()
        found = services().queries.list_tasks(actor, status=status, assignee=actor.id)
        return [task_response(t) for t in found]

    @server.tool()
    def get_task(task_id: Identifier) -> TaskResponse:
        """One task you may see, in full. A task you may not see is reported as not found."""
        return task_response(unwrap(services().queries.get_task(current_actor.get(), task_id)))
