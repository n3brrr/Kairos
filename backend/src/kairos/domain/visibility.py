"""Who may see what (design §6.9): tasks, and the registry of projects and agent profiles.

Field-level context (parent summary, blockers) is the read model's job in later slices; these are
the rules it must apply. Every entry point (REST today, MCP later) uses these functions.
"""

from kairos.domain.actor import Actor, ActorKind, AgentProfile
from kairos.domain.model import Task
from kairos.domain.registry import is_plain_orchestrator

_AGENT_KINDS = frozenset({ActorKind.AGENT, ActorKind.ORCHESTRATOR})


def can_view_task(actor: Actor, task: Task) -> bool:
    """The owner and the orchestrator see every task; an agent sees what it carries, and what it
    proposed for as long as nobody else carries it."""
    if actor.kind in (ActorKind.OWNER, ActorKind.ORCHESTRATOR):
        return True
    if actor.kind is ActorKind.AGENT:
        if task.assignee is not None:
            return task.assignee == actor.id
        return task.created_by == actor.id
    return False


def _sees_whole_registry(actor: Actor) -> bool:
    """The owner and the orchestrator session itself; a subagent acting for it (`via` set) is
    treated like any agent, the safe side."""
    return actor.kind is ActorKind.OWNER or is_plain_orchestrator(actor)


def can_view_project(actor: Actor, project_id: str, own_profile: AgentProfile | None) -> bool:
    """The whole registry for the owner and the orchestrator session; an agent sees the projects
    its own stored profile (`own_profile`, `None` when it has none) may work on."""
    if _sees_whole_registry(actor):
        return True
    return (
        actor.kind in _AGENT_KINDS
        and own_profile is not None
        and own_profile.id == actor.id
        and project_id in own_profile.allowed_project_ids
    )


def can_view_profile(actor: Actor, profile: AgentProfile) -> bool:
    """The whole registry for the owner and the orchestrator session; an agent sees itself."""
    return _sees_whole_registry(actor) or (actor.kind in _AGENT_KINDS and profile.id == actor.id)
