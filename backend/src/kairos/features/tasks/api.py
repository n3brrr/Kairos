"""`/api/tasks`: list, read, history, create and move. Thin: the domain decides, this translates."""

from datetime import date, datetime
from typing import Annotated, Literal

from fastapi import APIRouter, Request
from pydantic import BaseModel

from kairos.adapters.http.edges import (
    CleanText,
    Drafts,
    FreeText,
    Identifier,
    Labels,
    LongText,
    Strict,
)
from kairos.adapters.http.errors import PROBLEM_RESPONSES, or_refuse
from kairos.adapters.runtime import NewId
from kairos.domain.model import Criterion, Priority, Subtask, Task
from kairos.domain.status import Status, SubtaskStatus
from kairos.features.auth.guard import OwnerActor
from kairos.features.history.api import EventResponse, event_response
from kairos.features.tasks.queries import TaskQueries
from kairos.features.tasks.service import TaskService

router = APIRouter(prefix="/api/tasks", tags=["tasks"], responses=PROBLEM_RESPONSES)


class EvidenceResponse(BaseModel):
    kind: str
    content: str
    added_by: str


class CriterionResponse(BaseModel):
    id: str
    text: str
    evidence: list[EvidenceResponse]


class SubtaskResponse(BaseModel):
    id: str
    title: str
    status: SubtaskStatus


class TaskResponse(BaseModel):
    id: str
    title: str
    type: str
    project_id: str
    created_by: str
    parent_id: str | None
    status: Status
    priority: Priority
    description: str
    labels: list[str]
    start_date: date | None
    due_date: date | None
    recurrence: str | None
    criteria: list[CriterionResponse]
    subtasks: list[SubtaskResponse]
    blocked_by: list[str]
    assignee: str | None
    delivery_summary: str
    working_notes: str
    status_since: datetime | None = None
    """When it entered its status. Only the owner's task reads fill it."""


def task_response(task: Task, status_since: datetime | None = None) -> TaskResponse:
    return TaskResponse(
        status_since=status_since,
        id=task.id,
        title=task.title,
        type=task.type,
        project_id=task.project_id,
        created_by=task.created_by,
        parent_id=task.parent_id,
        status=task.status,
        priority=task.priority,
        description=task.description,
        labels=list(task.labels),
        start_date=task.start_date,
        due_date=task.due_date,
        recurrence=task.recurrence,
        criteria=[
            CriterionResponse(
                id=c.id,
                text=c.text,
                evidence=[
                    EvidenceResponse(kind=e.kind.value, content=e.content, added_by=e.added_by)
                    for e in c.evidence
                ],
            )
            for c in task.criteria
        ],
        subtasks=[SubtaskResponse(id=s.id, title=s.title, status=s.status) for s in task.subtasks],
        blocked_by=sorted(task.blocked_by),
        assignee=task.assignee,
        delivery_summary=task.delivery_summary,
        working_notes=task.working_notes,
    )


class CriterionDraft(Strict):
    id: Identifier
    text: CleanText


class SubtaskDraft(Strict):
    id: Identifier
    title: CleanText


class CreateTaskRequest(Strict):
    """What the owner decides about a new task. Who created it and its status are not asked."""

    id: Identifier | None = None
    title: CleanText
    type: Identifier
    project_id: Identifier
    parent_id: Identifier | None = None
    description: FreeText = ""
    priority: Priority = Priority.P2
    labels: Labels = []
    start_date: date | None = None
    due_date: date | None = None
    recurrence: CleanText | None = None
    criteria: Annotated[list[CriterionDraft], Drafts] = []
    subtasks: Annotated[list[SubtaskDraft], Drafts] = []


class MoveRequest(Strict):
    to: Status
    reason: CleanText | None = None
    override_reason: CleanText | None = None
    expected_status: Status | None = None
    """The status the caller saw. A task that has left it is not moved (`409 stale`)."""


class AssignRequest(Strict):
    agent_id: Identifier


class UnassignRequest(Strict):
    reason: CleanText


class UpdateTaskRequest(Strict):
    """The fields the owner edits in place. Only the ones sent change; `null` clears a date."""

    title: CleanText = ""
    description: FreeText = ""
    priority: Priority = Priority.P2
    labels: Labels = []
    start_date: date | None = None
    due_date: date | None = None
    recurrence: CleanText | None = None


class CommentRequest(Strict):
    text: LongText


class CommentResponse(BaseModel):
    author: str
    text: str
    at: datetime


@router.get("", operation_id="list_tasks")
def list_tasks(
    request: Request,
    actor: OwnerActor,
    status: Status | None = None,
    assignee: str | None = None,
    sort: Literal["created", "priority"] = "created",
) -> list[TaskResponse]:
    """`sort=priority` puts P0 first; ties keep creation order."""
    queries: TaskQueries = request.app.state.queries
    tasks = queries.list_tasks(
        actor, status=status, assignee=assignee, by_priority=sort == "priority"
    )
    since = queries.status_times(actor, [t.id for t in tasks])
    return [task_response(t, since.get(t.id)) for t in tasks]


@router.get("/{task_id}", operation_id="get_task")
def get_task(task_id: str, request: Request, actor: OwnerActor) -> TaskResponse:
    queries: TaskQueries = request.app.state.queries
    task = or_refuse(queries.get_task(actor, task_id))
    return task_response(task, queries.status_times(actor, [task.id]).get(task.id))


@router.get("/{task_id}/history", operation_id="get_task_history")
def get_task_history(task_id: str, request: Request, actor: OwnerActor) -> list[EventResponse]:
    queries: TaskQueries = request.app.state.queries
    return [event_response(r) for r in or_refuse(queries.task_history(actor, task_id))]


@router.get("/{task_id}/comments", operation_id="list_comments")
def list_comments(task_id: str, request: Request, actor: OwnerActor) -> list[CommentResponse]:
    """Oldest first."""
    queries: TaskQueries = request.app.state.queries
    found = or_refuse(queries.comments(actor, task_id))
    return [CommentResponse(author=c.author, text=c.text, at=c.at) for c in found]


def task_draft(body: CreateTaskRequest, created_by: str, new_id: NewId) -> Task:
    """The task a request describes; the server makes the id when the client sent none."""
    return Task(
        id=body.id or new_id(),
        title=body.title,
        type=body.type,
        project_id=body.project_id,
        created_by=created_by,
        parent_id=body.parent_id,
        priority=body.priority,
        description=body.description,
        labels=tuple(body.labels),
        start_date=body.start_date,
        due_date=body.due_date,
        recurrence=body.recurrence,
        criteria=tuple(Criterion(c.id, c.text) for c in body.criteria),
        subtasks=tuple(Subtask(s.id, s.title) for s in body.subtasks),
    )


@router.post("", operation_id="create_task")
def create_task(body: CreateTaskRequest, request: Request, actor: OwnerActor) -> TaskResponse:
    service: TaskService = request.app.state.tasks
    draft = task_draft(body, actor.id, request.app.state.new_id)
    return task_response(or_refuse(service.create_task(actor, draft)).task)


@router.post("/{task_id}/move", operation_id="move_task")
def move_task(task_id: str, body: MoveRequest, request: Request, actor: OwnerActor) -> TaskResponse:
    service: TaskService = request.app.state.tasks
    decision = service.move_task(
        actor,
        task_id,
        body.to,
        reason=body.reason,
        override_reason=body.override_reason,
        expected=body.expected_status,
    )
    return task_response(or_refuse(decision).task)


@router.post("/{task_id}/assign", operation_id="assign_task")
def assign_task(
    task_id: str, body: AssignRequest, request: Request, actor: OwnerActor
) -> TaskResponse:
    service: TaskService = request.app.state.tasks
    return task_response(or_refuse(service.assign_task(actor, task_id, body.agent_id)).task)


@router.post("/{task_id}/unassign", operation_id="unassign_task")
def unassign_task(
    task_id: str, body: UnassignRequest, request: Request, actor: OwnerActor
) -> TaskResponse:
    service: TaskService = request.app.state.tasks
    return task_response(or_refuse(service.unassign_task(actor, task_id, body.reason)).task)


@router.patch("/{task_id}", operation_id="update_task")
def update_task(
    task_id: str, body: UpdateTaskRequest, request: Request, actor: OwnerActor
) -> TaskResponse:
    """Change only the fields the body names."""
    service: TaskService = request.app.state.tasks
    changes: dict[str, object] = {name: getattr(body, name) for name in body.model_fields_set}
    if "labels" in changes:
        changes["labels"] = tuple(body.labels)
    return task_response(or_refuse(service.update_fields(actor, task_id, changes)).task)


@router.post("/{task_id}/comments", operation_id="add_comment")
def add_comment(
    task_id: str, body: CommentRequest, request: Request, actor: OwnerActor
) -> TaskResponse:
    service: TaskService = request.app.state.tasks
    return task_response(or_refuse(service.comment(actor, task_id, body.text)).task)
