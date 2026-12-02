"""The tools only the orchestrator session has: see the whole board and coordinate it (design §6.2).

Every name starts with `orchestrator_`, the prefix `visible_tools` hides from everyone else. Hiding
is a convenience: a tool is a thin translation of a use case or a query with the caller's `Actor`,
so an agent that calls one by name gets what it could already read, and the domain refuses every
write that is not its own (golden rule 1). There is no tool to approve, cancel, delete or resolve.
"""

from collections.abc import Callable

from mcp.server.mcpserver import MCPServer

from kairos.domain.status import Status
from kairos.features.mcp.auth import current_actor
from kairos.features.mcp.services import McpServices
from kairos.features.registry.api import (
    AgentResponse,
    ProjectResponse,
    ProposalResponse,
    agent_response,
    project_response,
    proposal_response,
)
from kairos.features.tasks.api import TaskResponse, task_response


def register_orchestrator_tools(server: MCPServer, services: Callable[[], McpServices]) -> None:
    @server.tool()
    def orchestrator_list_tasks(
        status: Status | None = None, assignee: str | None = None
    ) -> list[TaskResponse]:
        """Every task you may see, optionally only one status or one assignee."""
        found = services().queries.list_tasks(current_actor.get(), status=status, assignee=assignee)
        return [task_response(t) for t in found]

    @server.tool()
    def orchestrator_list_agents() -> list[AgentResponse]:
        """The registered agent profiles you may see: who can carry which kind of task."""
        return [
            agent_response(a) for a in services().registry_queries.list_agents(current_actor.get())
        ]

    @server.tool()
    def orchestrator_list_projects() -> list[ProjectResponse]:
        """The projects you may see, with their status."""
        found = services().registry_queries.list_projects(current_actor.get())
        return [project_response(p) for p in found]

    @server.tool()
    def orchestrator_list_proposals() -> list[ProposalResponse]:
        """Your project proposals that wait for the owner's decision."""
        found = services().registry.pending_project_proposals(current_actor.get())
        return [proposal_response(p) for p in found]
