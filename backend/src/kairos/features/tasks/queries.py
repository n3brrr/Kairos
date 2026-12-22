"""Reading tasks, requests and history, filtered by what the actor may see (design §6.9)."""

from collections.abc import Sequence
from datetime import datetime

from sqlalchemy import Engine

from kairos.adapters.db.engine import read_connection
from kairos.domain.actor import Actor, ActorKind
from kairos.domain.decision import Rejected, RejectionCode
from kairos.domain.events import EventType
from kairos.domain.model import ApprovalRequest, Task
from kairos.domain.status import Status
from kairos.domain.visibility import can_view_task
from kairos.features.history.log import EventRecord, latest_times, newest_for
from kairos.features.tasks.repository import Comment, TaskRepository

_HISTORY_LIMIT = 1000
_QUEUE_VIEWERS = frozenset({ActorKind.OWNER, ActorKind.ORCHESTRATOR})
_NOT_FOUND = Rejected(RejectionCode.NOT_FOUND, "No such task.")


class TaskQueries:
    """A task the actor may not see answers exactly like one that does not exist."""

    def __init__(self, engine: Engine) -> None:
        self._engine = engine

    def get_task(self, actor: Actor, task_id: str) -> Task | Rejected:
        with read_connection(self._engine) as conn:
            task = TaskRepository(conn).get(task_id)
        return task if task is not None and can_view_task(actor, task) else _NOT_FOUND

    def list_tasks(
        self,
        actor: Actor,
        *,
        status: Status | None = None,
        assignee: str | None = None,
        by_priority: bool = False,
    ) -> list[Task]:
        with read_connection(self._engine) as conn:
            tasks = TaskRepository(conn).list_tasks(
                status=status, assignee=assignee, by_priority=by_priority
            )
        return [task for task in tasks if can_view_task(actor, task)]

    def pending_requests(self, actor: Actor) -> list[ApprovalRequest]:
        """The approval queue: for the owner and the orchestrator. Agents see none."""
        if actor.kind not in _QUEUE_VIEWERS:
            return []
        with read_connection(self._engine) as conn:
            return TaskRepository(conn).pending_requests()

    def request_times(self, actor: Actor, task_ids: Sequence[str]) -> dict[str, datetime]:
        """When each task last asked for the owner's decision."""
        if actor.kind not in _QUEUE_VIEWERS:
            return {}
        with read_connection(self._engine) as conn:
            return latest_times(conn, EventType.APPROVAL_REQUESTED, task_ids)

    def status_times(self, actor: Actor, task_ids: Sequence[str]) -> dict[str, datetime]:
        """When each task entered its status: its latest move, else its creation."""
        if actor.kind is not ActorKind.OWNER:
            return {}
        with read_connection(self._engine) as conn:
            # Projects and epics record `item_created` too and may share the id; theirs has no
            # status.
            created = latest_times(conn, EventType.ITEM_CREATED, task_ids, payload_key="status")
            return created | latest_times(conn, EventType.STATUS_CHANGED, task_ids)

    def task_history(self, actor: Actor, task_id: str) -> list[EventRecord] | Rejected:
        with read_connection(self._engine) as conn:
            task = TaskRepository(conn).get(task_id)
            if task is None or not can_view_task(actor, task):
                return _NOT_FOUND
            return newest_for(conn, task_id, _HISTORY_LIMIT)

    def comments(self, actor: Actor, task_id: str) -> list[Comment] | Rejected:
        """Oldest first, with `get_task`'s visibility."""
        with read_connection(self._engine) as conn:
            repository = TaskRepository(conn)
            task = repository.get(task_id)
            if task is None or not can_view_task(actor, task):
                return _NOT_FOUND
            return repository.comments(task_id)
