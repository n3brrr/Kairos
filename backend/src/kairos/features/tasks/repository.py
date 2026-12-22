"""Storing tasks and what hangs from them. Works inside the caller's transaction, never commits.

A task is one `items` row plus rows in `criteria`, `evidence`, `dependencies` and, for its
subtasks, more `items` rows. `save` upserts the item and writes only the children that differ from
the task it is told was there (evidence is long, and most writes do not touch it).
"""

from collections.abc import Iterable, Sequence
from dataclasses import dataclass, replace
from datetime import UTC, datetime

from sqlalchemy import (
    ColumnElement,
    Connection,
    Integer,
    RowMapping,
    case,
    delete,
    func,
    insert,
    literal_column,
    select,
    update,
)
from sqlalchemy.dialects.sqlite import insert as sqlite_insert

from kairos.adapters.db.schema import (
    approval_requests,
    comments,
    criteria,
    dependencies,
    evidence,
    items,
    task_types,
)
from kairos.domain.model import (
    ApprovalRequest,
    Criterion,
    Evidence,
    EvidenceKind,
    Priority,
    RequestKind,
    RequestState,
    Subtask,
    Task,
    TaskType,
)
from kairos.domain.status import Status, SubtaskStatus

_QUEUE_STATUSES = (Status.READY.value, Status.IN_PROGRESS.value)


@dataclass(frozen=True)
class Comment:
    task_id: str
    author: str
    text: str
    at: datetime


def _subtask_row_id(task_id: str, subtask_id: str) -> str:
    """Subtask ids are only unique within their task, but `items.id` is global."""
    return f"{task_id}:{subtask_id}"


def _task(
    row: RowMapping,
    criteria: tuple[Criterion, ...],
    subtasks: tuple[Subtask, ...],
    blocked_by: frozenset[str],
) -> Task:
    return Task(
        id=row["id"],
        title=row["title"],
        type=row["type"],
        project_id=row["project_id"],
        created_by=row["created_by"],
        parent_id=row["parent_id"],
        status=Status(row["status"]),
        priority=Priority(row["priority"]),
        description=row["description"],
        labels=tuple(row["labels"]),
        start_date=row["start_date"],
        due_date=row["due_date"],
        recurrence=row["recurrence"],
        criteria=criteria,
        subtasks=subtasks,
        blocked_by=blocked_by,
        assignee=row["assignee_id"],
        delivery_summary=row["delivery_summary"],
        working_notes=row["working_notes"],
    )


class TaskRepository:
    def __init__(self, conn: Connection) -> None:
        self._conn = conn

    # --- tasks ---------------------------------------------------------------------------

    def get(self, task_id: str) -> Task | None:
        found = self._load([items.c.id == task_id])
        return found[0] if found else None

    def list_tasks(
        self,
        *,
        status: Status | None = None,
        assignee: str | None = None,
        by_priority: bool = False,
    ) -> list[Task]:
        wanted: list[ColumnElement[bool]] = []
        if status is not None:
            wanted.append(items.c.status == status.value)
        if assignee is not None:
            wanted.append(items.c.assignee_id == assignee)
        # Creation order (rowid) is always the tie-breaker; priority, when asked, goes first.
        order: list[ColumnElement[int]] = [literal_column("items.rowid", type_=Integer)]
        if by_priority:
            rank: ColumnElement[int] = case(
                {p.value: i for i, p in enumerate(Priority)},
                value=items.c.priority,
                else_=len(Priority),
            )
            order = [rank, *order]
        return self._load(wanted, order)

    def save(self, task: Task, before: Task | None = None) -> None:
        """Store the task. `before` is what this same transaction loaded, and only what differs
        from it is written; without it everything the task holds is replaced."""
        values: dict[str, object] = {
            "id": task.id,
            "kind": "task",
            "parent_id": task.parent_id,
            "title": task.title,
            "status": task.status.value,
            "project_id": task.project_id,
            "type": task.type,
            "priority": task.priority.value,
            "description": task.description,
            "labels": list(task.labels),
            "start_date": task.start_date,
            "due_date": task.due_date,
            "recurrence": task.recurrence,
            "created_by": task.created_by,
            "assignee_id": task.assignee,
            "delivery_summary": task.delivery_summary,
            "working_notes": task.working_notes,
        }
        statement = sqlite_insert(items).values(**values)
        changed = {key: statement.excluded[key] for key in values if key not in ("id", "kind")}
        self._conn.execute(statement.on_conflict_do_update(index_elements=["id"], set_=changed))
        if before is None:
            self._delete_children(task.id)
            before = replace(task, criteria=(), subtasks=(), blocked_by=frozenset[str]())
        self._save_criteria(task.id, before.criteria, task.criteria)
        if task.blocked_by != before.blocked_by:
            self._save_blockers(task)
        if task.subtasks != before.subtasks:
            self._save_subtasks(task)

    def _delete_children(self, task_id: str) -> None:
        c = self._conn
        c.execute(delete(evidence).where(evidence.c.task_id == task_id))
        c.execute(delete(criteria).where(criteria.c.task_id == task_id))
        c.execute(delete(dependencies).where(dependencies.c.task_id == task_id))
        c.execute(delete(items).where(items.c.kind == "subtask", items.c.parent_id == task_id))

    def _save_criteria(
        self, task_id: str, before: tuple[Criterion, ...], after: tuple[Criterion, ...]
    ) -> None:
        c = self._conn
        old = {criterion.id: (n, criterion) for n, criterion in enumerate(before)}
        for gone in old.keys() - {criterion.id for criterion in after}:
            self._delete_evidence(task_id, gone)
            c.execute(delete(criteria).where(criteria.c.task_id == task_id, criteria.c.id == gone))
        for position, criterion in enumerate(after):
            was = old.get(criterion.id)
            if was is None:
                c.execute(
                    insert(criteria).values(
                        task_id=task_id, id=criterion.id, position=position, text=criterion.text
                    )
                )
            elif (was[0], was[1].text) != (position, criterion.text):
                c.execute(
                    update(criteria)
                    .where(criteria.c.task_id == task_id, criteria.c.id == criterion.id)
                    .values(position=position, text=criterion.text)
                )
            self._save_evidence(task_id, criterion, was[1].evidence if was is not None else ())

    def _save_evidence(
        self, task_id: str, criterion: Criterion, before: tuple[Evidence, ...]
    ) -> None:
        """Add the new pieces; anything other than an addition rewrites the criterion's list."""
        kept = len(before)
        if criterion.evidence[:kept] != before:
            self._delete_evidence(task_id, criterion.id)
            kept = 0
        for position, proof in enumerate(criterion.evidence[kept:], start=kept):
            self._conn.execute(
                insert(evidence).values(
                    task_id=task_id,
                    criterion_id=criterion.id,
                    position=position,
                    kind=proof.kind.value,
                    content=proof.content,
                    added_by=proof.added_by,
                )
            )

    def _delete_evidence(self, task_id: str, criterion_id: str) -> None:
        self._conn.execute(
            delete(evidence).where(
                evidence.c.task_id == task_id, evidence.c.criterion_id == criterion_id
            )
        )

    def _save_blockers(self, task: Task) -> None:
        c = self._conn
        c.execute(delete(dependencies).where(dependencies.c.task_id == task.id))
        for blocker in sorted(task.blocked_by):
            c.execute(insert(dependencies).values(task_id=task.id, blocker_id=blocker))

    def _save_subtasks(self, task: Task) -> None:
        c = self._conn
        c.execute(delete(items).where(items.c.kind == "subtask", items.c.parent_id == task.id))
        for position, subtask in enumerate(task.subtasks):
            c.execute(
                insert(items).values(
                    id=_subtask_row_id(task.id, subtask.id),
                    kind="subtask",
                    parent_id=task.id,
                    title=subtask.title,
                    status=subtask.status.value,
                    position=position,
                )
            )

    def _load(
        self, wanted: Sequence[ColumnElement[bool]], order: Sequence[ColumnElement[int]] = ()
    ) -> list[Task]:
        """The tasks that match, whole, in one query per table however many they are."""
        c = self._conn
        matching = select(items).where(items.c.kind == "task", *wanted)
        rows = c.execute(matching.order_by(*order)).mappings().all()
        if not rows:
            return []
        ids = matching.with_only_columns(items.c.id)
        proofs: dict[tuple[str, str], list[Evidence]] = {}
        for proof in c.execute(
            select(evidence).where(evidence.c.task_id.in_(ids)).order_by(evidence.c.position)
        ).mappings():
            proofs.setdefault((proof["task_id"], proof["criterion_id"]), []).append(
                Evidence(EvidenceKind(proof["kind"]), proof["content"], proof["added_by"])
            )
        found_criteria: dict[str, list[Criterion]] = {}
        for crit in c.execute(
            select(criteria).where(criteria.c.task_id.in_(ids)).order_by(criteria.c.position)
        ).mappings():
            task_id: str = crit["task_id"]
            attached = tuple(proofs.get((task_id, crit["id"]), ()))
            found_criteria.setdefault(task_id, []).append(
                Criterion(crit["id"], crit["text"], attached)
            )
        blockers: dict[str, set[str]] = {}
        for link in c.execute(
            select(dependencies).where(dependencies.c.task_id.in_(ids))
        ).mappings():
            blockers.setdefault(link["task_id"], set()).add(link["blocker_id"])
        subtasks: dict[str, list[Subtask]] = {}
        # Aliased: `ids` selects from `items` too.
        child = items.alias("child")
        for sub in c.execute(
            select(child)
            .where(child.c.kind == "subtask", child.c.parent_id.in_(ids))
            .order_by(child.c.position)
        ).mappings():
            parent: str = sub["parent_id"]
            subtask_id = sub["id"].removeprefix(_subtask_row_id(parent, ""))
            subtasks.setdefault(parent, []).append(
                Subtask(subtask_id, sub["title"], SubtaskStatus(sub["status"]))
            )
        return [
            _task(
                row,
                tuple(found_criteria.get(row["id"], ())),
                tuple(subtasks.get(row["id"], ())),
                frozenset(blockers.get(row["id"], ())),
            )
            for row in rows
        ]

    # --- what the gates, the queue and dependencies need ----------------------------------

    def get_task_type(self, name: str) -> TaskType | None:
        row = (
            self._conn.execute(select(task_types).where(task_types.c.name == name))
            .mappings()
            .first()
        )
        if row is None:
            return None
        return TaskType(
            row["name"], frozenset(row["required_fields"]), tuple(row["criteria_template"])
        )

    def blocked_by_map(self) -> dict[str, frozenset[str]]:
        """Every task id mapped to the ids that block it (empty when none)."""
        found: dict[str, set[str]] = {
            task_id: set()
            for task_id in self._conn.execute(select(items.c.id).where(items.c.kind == "task"))
            .scalars()
            .all()
        }
        for row in self._conn.execute(select(dependencies)).mappings():
            found.setdefault(row["task_id"], set()).add(row["blocker_id"])
        return {task_id: frozenset(blockers) for task_id, blockers in found.items()}

    def statuses(self, ids: Iterable[str]) -> dict[str, Status]:
        wanted = list(ids)
        if not wanted:
            return {}
        rows = self._conn.execute(
            select(items.c.id, items.c.status).where(items.c.kind == "task", items.c.id.in_(wanted))
        )
        return {row.id: Status(row.status) for row in rows}

    def other_in_progress(self, agent_id: str, *, excluding: str) -> frozenset[str]:
        rows = self._conn.execute(
            select(items.c.id).where(
                items.c.kind == "task",
                items.c.status == Status.IN_PROGRESS.value,
                items.c.assignee_id == agent_id,
                items.c.id != excluding,
            )
        )
        return frozenset(rows.scalars().all())

    def load(self, agent_id: str) -> int:
        """How many of the agent's tasks take a slot of its queue (`READY` and `IN_PROGRESS`)."""
        count = self._conn.execute(
            select(func.count()).where(
                items.c.kind == "task",
                items.c.assignee_id == agent_id,
                items.c.status.in_(_QUEUE_STATUSES),
            )
        ).scalar_one()
        return int(count)

    # --- approval requests and comments ----------------------------------------------------

    def get_pending_request(self, task_id: str) -> ApprovalRequest | None:
        row = (
            self._conn.execute(
                select(approval_requests).where(
                    approval_requests.c.task_id == task_id,
                    approval_requests.c.state == RequestState.PENDING.value,
                )
            )
            .mappings()
            .first()
        )
        if row is None:
            return None
        return ApprovalRequest(
            row["task_id"],
            RequestKind(row["kind"]),
            row["requested_by"],
            row["reason"],
            RequestState.PENDING,
            row["note"],
        )

    def pending_requests(self) -> list[ApprovalRequest]:
        rows = self._conn.execute(
            select(approval_requests)
            .where(approval_requests.c.state == RequestState.PENDING.value)
            .order_by(approval_requests.c.id)
        ).mappings()
        return [
            ApprovalRequest(
                row["task_id"],
                RequestKind(row["kind"]),
                row["requested_by"],
                row["reason"],
                RequestState.PENDING,
                row["note"],
            )
            for row in rows
        ]

    def save_request(self, request: ApprovalRequest) -> None:
        """Insert a new pending request, or resolve the pending one of the same kind in place."""
        if request.state is not RequestState.PENDING:
            resolved = self._conn.execute(
                update(approval_requests)
                .where(
                    approval_requests.c.task_id == request.task_id,
                    approval_requests.c.kind == request.kind.value,
                    approval_requests.c.state == RequestState.PENDING.value,
                )
                .values(state=request.state.value, note=request.note)
            )
            if resolved.rowcount:
                return
        self._conn.execute(
            insert(approval_requests).values(
                task_id=request.task_id,
                kind=request.kind.value,
                requested_by=request.requested_by,
                reason=request.reason,
                state=request.state.value,
                note=request.note,
            )
        )

    def add_comment(self, comment: Comment) -> None:
        self._conn.execute(
            insert(comments).values(
                task_id=comment.task_id,
                author=comment.author,
                text=comment.text,
                at=comment.at.astimezone(UTC).isoformat(),
            )
        )

    def comments(self, task_id: str) -> list[Comment]:
        rows = self._conn.execute(
            select(comments).where(comments.c.task_id == task_id).order_by(comments.c.id)
        ).mappings()
        return [
            Comment(row["task_id"], row["author"], row["text"], datetime.fromisoformat(row["at"]))
            for row in rows
        ]
