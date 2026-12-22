"""The tools every agent has: read its context and its tasks, work them, propose more (design §8).

A tool is a thin translation: it takes the caller's `Actor` from the door (`current_actor`),
calls the use case or the query, and answers with the REST response models or, for a write or a
list of tasks, with the short ones of `summaries.py`. No permission lives here; a task the actor may not see answers exactly like one that does not exist, and there is no
tool to approve, cancel, delete or resolve anything: those use cases are not an agent's.
"""

from collections.abc import Callable
from typing import Any

from mcp.server.mcpserver import MCPServer
from pydantic import BaseModel

from kairos.adapters.http.edges import CleanText, FreeText, Identifier, Labels, LongText
from kairos.domain.actor import ActorKind
from kairos.domain.model import Evidence, EvidenceKind, Priority, Subtask
from kairos.domain.status import Status, SubtaskStatus
from kairos.features.access.api import AccessRequestResponse, Asked, access_response
from kairos.features.mcp.auth import current_actor
from kairos.features.mcp.results import unwrap
from kairos.features.mcp.services import McpServices
from kairos.features.mcp.summaries import TaskReceipt, TaskSummary, receipt, task_summary
from kairos.features.registry.api import AgentResponse, agent_response
from kairos.features.tasks.api import CreateTaskRequest, TaskResponse, task_draft, task_response


class IdentityResponse(BaseModel):
    """Who the server says is calling: built from the stored token and profile, not the client."""

    id: str
    kind: ActorKind
    via: str | None


class ContextResponse(BaseModel):
    identity: IdentityResponse
    profile: AgentResponse | None
    tasks: list[TaskSummary]
    in_progress: str | None


def register_agent_tools(server: MCPServer, services: Callable[[], McpServices]) -> None:
    @server.tool()
    def get_context() -> ContextResponse:
        """Who you are, your profile, the tasks assigned to you and the one in progress.

        A task in review is waiting for the owner's decision. Tasks are summaries:
        `get_task` gives one in full."""
        actor, s = current_actor.get(), services()
        profiles = [p for p in s.registry_queries.list_agents(actor) if p.id == actor.id]
        mine = s.queries.list_tasks(actor, assignee=actor.id)
        running = [t.id for t in mine if t.status is Status.IN_PROGRESS]
        return ContextResponse(
            identity=IdentityResponse(id=actor.id, kind=actor.kind, via=actor.via),
            profile=agent_response(profiles[0]) if profiles else None,
            tasks=[task_summary(t) for t in mine],
            in_progress=running[0] if running else None,
        )

    @server.tool()
    def list_my_tasks(status: Status | None = None) -> list[TaskSummary]:
        """The tasks assigned to you, optionally only those in one status.

        A summary of each: `get_task` gives one in full."""
        actor = current_actor.get()
        found = services().queries.list_tasks(actor, status=status, assignee=actor.id)
        return [task_summary(t) for t in found]

    @server.tool()
    def get_task(task_id: Identifier) -> TaskResponse:
        """One task you may see, in full. A task you may not see is reported as not found."""
        return task_response(unwrap(services().queries.get_task(current_actor.get(), task_id)))

    # --- working a task ---------------------------------------------------------------------

    @server.tool()
    def start_task(task_id: Identifier) -> TaskResponse:
        """Start a task assigned to you (ready to in progress). You may have one running.

        Answers with the whole task; the other writes answer with a short receipt."""
        decision = services().tasks.move_task(current_actor.get(), task_id, Status.IN_PROGRESS)
        return task_response(unwrap(decision).task)

    @server.tool()
    def release_task(task_id: Identifier, reason: CleanText) -> TaskReceipt:
        """Give a task back, with a reason: it returns to ready and loses its assignee."""
        decision = services().tasks.move_task(
            current_actor.get(), task_id, Status.READY, reason=reason
        )
        return receipt(decision)

    @server.tool()
    def comment_task(task_id: Identifier, text: LongText) -> TaskReceipt:
        """Add a comment to a task you carry."""
        return receipt(services().tasks.comment(current_actor.get(), task_id, text))

    @server.tool()
    def update_task(
        task_id: Identifier,
        title: CleanText | None = None,
        description: FreeText | None = None,
        priority: Priority | None = None,
        labels: Labels | None = None,
        delivery_summary: FreeText | None = None,
        working_notes: FreeText | None = None,
    ) -> TaskReceipt:
        """Change the fields you may: the delivery summary and working notes of your task, or
        anything in your own proposal. Only the fields you pass change."""
        given: dict[str, Any] = {
            "title": title,
            "description": description,
            "priority": priority,
            "labels": tuple(labels) if labels is not None else None,
            "delivery_summary": delivery_summary,
            "working_notes": working_notes,
        }
        changes = {name: value for name, value in given.items() if value is not None}
        return receipt(services().tasks.update_fields(current_actor.get(), task_id, changes))

    @server.tool()
    def attach_evidence(
        task_id: Identifier, criterion_id: Identifier, kind: EvidenceKind, content: LongText
    ) -> TaskReceipt:
        """Record evidence that a criterion of your task is met (text, a link or command output)."""
        actor = current_actor.get()
        evidence = Evidence(kind, content, added_by=actor.id)
        return receipt(services().tasks.attach_evidence(actor, task_id, criterion_id, evidence))

    @server.tool()
    def submit_for_review(task_id: Identifier, summary: CleanText) -> TaskReceipt:
        """Hand your task to the owner: write the delivery summary, then move it to review.

        If the move is refused (a criterion without evidence, a subtask still open) the summary
        stays written and the answer lists the gates that failed."""
        actor, tasks = current_actor.get(), services().tasks
        unwrap(tasks.update_fields(actor, task_id, {"delivery_summary": summary}))
        return receipt(tasks.move_task(actor, task_id, Status.IN_REVIEW))

    @server.tool()
    def request_cancellation(task_id: Identifier, reason: CleanText) -> TaskReceipt:
        """Ask the owner to cancel your task. Only the owner decides; the task does not change."""
        return receipt(services().tasks.request_cancellation(current_actor.get(), task_id, reason))

    # --- proposing and subtasks -------------------------------------------------------------

    @server.tool()
    def propose_task(task: CreateTaskRequest) -> TaskReceipt:
        """Propose a task inside your scope. It starts as a proposal; others triage it."""
        s, actor = services(), current_actor.get()
        return receipt(s.tasks.create_task(actor, task_draft(task, actor.id, s.new_id)))

    @server.tool()
    def add_subtask(task_id: Identifier, subtask_id: Identifier, title: CleanText) -> TaskReceipt:
        """Add a step to a task. You may do it inside your own proposal."""
        decision = services().tasks.add_subtask(
            current_actor.get(), task_id, Subtask(subtask_id, title)
        )
        return receipt(decision)

    @server.tool()
    def move_subtask(
        task_id: Identifier,
        subtask_id: Identifier,
        to: SubtaskStatus,
        reason: CleanText | None = None,
    ) -> TaskReceipt:
        """Move a step of your task in progress (to do, in progress, in review). Only the owner
        closes a step."""
        decision = services().tasks.move_subtask(
            current_actor.get(), task_id, subtask_id, to, reason=reason
        )
        return receipt(decision)

    # --- permissions ------------------------------------------------------------------------

    @server.tool()
    def request_access(task_types: Asked, project_ids: Asked) -> AccessRequestResponse:
        """Ask the owner for more task types or projects. Nothing changes until they approve."""
        made = services().access.request_widen(
            current_actor.get(), frozenset(task_types), frozenset(project_ids)
        )
        return access_response(unwrap(made))
