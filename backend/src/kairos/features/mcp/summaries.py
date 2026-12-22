"""What the tools answer with instead of a whole task: agents pay for every byte they read.

A write answers with a receipt and a list with one summary per task, so neither grows with the
evidence, the comments or the description. `get_task` (and `start_task`) give the task in full.
"""

from pydantic import BaseModel

from kairos.domain.decision import Decision
from kairos.domain.model import Priority, Task
from kairos.domain.status import SUBTASK_OPEN, Status
from kairos.features.mcp.results import unwrap


class TaskReceipt(BaseModel):
    id: str
    title: str
    status: Status
    assignee: str | None


class TaskSummary(BaseModel):
    """`subtasks_open` counts the steps that still keep the task from going to review."""

    id: str
    title: str
    type: str
    project_id: str
    parent_id: str | None
    status: Status
    priority: Priority
    assignee: str | None
    blocked_by: list[str]
    criteria_total: int
    criteria_with_evidence: int
    subtasks_total: int
    subtasks_open: int


def receipt(decision: Decision) -> TaskReceipt:
    """What the write left, or end the tool call with the refusal."""
    task = unwrap(decision).task
    return TaskReceipt(id=task.id, title=task.title, status=task.status, assignee=task.assignee)


def task_summary(task: Task) -> TaskSummary:
    return TaskSummary(
        id=task.id,
        title=task.title,
        type=task.type,
        project_id=task.project_id,
        parent_id=task.parent_id,
        status=task.status,
        priority=task.priority,
        assignee=task.assignee,
        blocked_by=sorted(task.blocked_by),
        criteria_total=len(task.criteria),
        criteria_with_evidence=sum(bool(c.evidence) for c in task.criteria),
        subtasks_total=len(task.subtasks),
        subtasks_open=sum(s.status in SUBTASK_OPEN for s in task.subtasks),
    )
