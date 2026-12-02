"""The tools only the orchestrator session has: see the whole board and coordinate it (design §6.2).

Every name starts with `orchestrator_`, the prefix `visible_tools` hides from everyone else. Hiding
is a convenience: a tool is a thin translation of a use case or a query with the caller's `Actor`,
so an agent that calls one by name gets what it could already read, and the domain refuses every
write that is not its own (golden rule 1). There is no tool to approve, cancel, delete or resolve.
"""

from collections.abc import Callable
from typing import Annotated

from mcp.server.mcpserver import MCPServer
from pydantic import Field

from kairos.adapters.http.edges import CleanText, FreeText, Identifier, Labels
from kairos.domain.actor import ActorKind, AgentProfile
from kairos.domain.decision import Decision
from kairos.domain.registry import Epic, Project, ProjectStatus
from kairos.domain.status import Status
from kairos.features.mcp.auth import current_actor
from kairos.features.mcp.results import unwrap
from kairos.features.mcp.services import McpServices
from kairos.features.registry.api import (
    MAX_QUEUE_LIMIT,
    AgentResponse,
    EpicResponse,
    ProjectResponse,
    ProposalResponse,
    agent_response,
    epic_response,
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

    # --- coordinating the board (inside the orchestrator's own scope) --------------------------

    @server.tool()
    def orchestrator_assign_task(task_id: Identifier, agent_id: Identifier) -> TaskResponse:
        """Assign a ready task to an agent whose profile holds its type and project and whose
        queue has room. You never assign a task to yourself: the orchestrator carries none."""
        return _task(services().tasks.assign_task(current_actor.get(), task_id, agent_id))

    @server.tool()
    def orchestrator_unassign_task(task_id: Identifier, reason: CleanText) -> TaskResponse:
        """Take a ready task away from its assignee, with a reason."""
        return _task(services().tasks.unassign_task(current_actor.get(), task_id, reason))

    @server.tool()
    def orchestrator_triage_task(
        task_id: Identifier, to: Status, reason: CleanText | None = None
    ) -> TaskResponse:
        """Move a task as triage: proposed to backlog, backlog to ready, or a running task back to
        ready (give the reason; it loses its assignee). Cancelling, approving and every other move
        are the owner's."""
        decision = services().tasks.move_task(current_actor.get(), task_id, to, reason=reason)
        return _task(decision)

    @server.tool()
    def orchestrator_add_dependency(task_id: Identifier, blocker_id: Identifier) -> TaskResponse:
        """Make `task_id` wait for `blocker_id` (a cycle is refused)."""
        return _task(services().tasks.add_dependency(current_actor.get(), task_id, blocker_id))

    @server.tool()
    def orchestrator_remove_dependency(task_id: Identifier, blocker_id: Identifier) -> TaskResponse:
        """Stop `task_id` from waiting for `blocker_id`."""
        return _task(services().tasks.remove_dependency(current_actor.get(), task_id, blocker_id))

    @server.tool()
    def orchestrator_create_epic(
        id: Identifier, project_id: Identifier, title: CleanText
    ) -> EpicResponse:
        """Create an epic in a project your profile holds."""
        epic = Epic(id, project_id, title)
        return epic_response(
            unwrap(services().registry.create_epic(current_actor.get(), epic)).item
        )

    @server.tool()
    def orchestrator_register_agent(
        id: Identifier,
        kind: ActorKind,
        allowed_task_types: list[Identifier],
        allowed_project_ids: list[Identifier],
        queue_limit: Annotated[int, Field(le=MAX_QUEUE_LIMIT)],
    ) -> AgentResponse:
        """Register an `agent` profile inside your own scope: no project, task type or queue
        wider than yours."""
        profile = AgentProfile(
            id, kind, frozenset(allowed_task_types), frozenset(allowed_project_ids), queue_limit
        )
        decision = services().registry.register_agent(current_actor.get(), profile)
        return agent_response(unwrap(decision).item)

    # --- asking the owner (nothing changes until the owner approves) ----------------------------

    @server.tool()
    def orchestrator_propose_project(
        id: Identifier, title: CleanText, area: CleanText, summary: FreeText, files: Labels
    ) -> ProposalResponse:
        """Ask the owner to open a project. Say why in the summary and list the files involved."""
        decision = services().registry.propose_open_project(
            current_actor.get(), Project(id, title, area), summary, tuple(files)
        )
        return proposal_response(unwrap(decision).proposal)

    @server.tool()
    def orchestrator_propose_project_status(
        project_id: Identifier, status: ProjectStatus, summary: FreeText, files: Labels
    ) -> ProposalResponse:
        """Ask the owner to move a project to another status."""
        decision = services().registry.propose_project_status(
            current_actor.get(), project_id, status, summary, tuple(files)
        )
        return proposal_response(unwrap(decision).proposal)


def _task(decision: Decision) -> TaskResponse:
    """The task a use case decided on, or end the tool call with the refusal."""
    return task_response(unwrap(decision).task)
