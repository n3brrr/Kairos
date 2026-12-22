"""Registering what tasks hang from: projects, epics and agent profiles.

A project is the owner's to create directly (the orchestrator proposes one, see
`proposals.py`). The owner and the orchestrator session (never a subagent) create epics. The
owner registers any agent profile; the orchestrator registers an `agent` profile only inside
its own scope, so nobody grants more than it holds (design §2, §6.1, §6.8; ADR-0007).
"""

from dataclasses import dataclass

from kairos.domain.actor import Actor, ActorKind, AgentProfile, effective_kind
from kairos.domain.decision import Rejected, RejectionCode
from kairos.domain.events import Event, EventType
from kairos.domain.model import is_blank
from kairos.domain.status import ProjectStatus

_RESERVED_IDS = frozenset({"owner", "system"})
"""Ids the history and the comments already use for someone who is not an agent."""


@dataclass(frozen=True)
class Project:
    """Highest-level container. A new project is `ACTIVE`; lifecycle changes come later."""

    id: str
    title: str
    area: str
    status: ProjectStatus = ProjectStatus.ACTIVE


@dataclass(frozen=True)
class Epic:
    """Groups tasks of one goal inside a project. Its status is derived, never stored."""

    id: str
    project_id: str
    title: str


@dataclass(frozen=True)
class Created[T]:
    """The thing to persist and the events to record with it."""

    item: T
    events: tuple[Event, ...]


type RegistryDecision[T] = Created[T] | Rejected


def is_plain_orchestrator(actor: Actor) -> bool:
    """The orchestrator session itself: a subagent acting for it (`via` set) does not count."""
    return effective_kind(actor) is ActorKind.ORCHESTRATOR


def holds_orchestrator_profile(actor: Actor, registrar: AgentProfile | None) -> bool:
    """Whether `registrar` is the stored `ORCHESTRATOR` profile of this orchestrator session."""
    return (
        is_plain_orchestrator(actor)
        and registrar is not None
        and registrar.kind is ActorKind.ORCHESTRATOR
        and registrar.id == actor.id
    )


def _owner_only(actor: Actor) -> Rejected | None:
    if effective_kind(actor) is not ActorKind.OWNER:
        return Rejected(RejectionCode.NOT_PERMITTED, "Only the owner registers this.")
    return None


def decide_create_project(
    actor: Actor, project: Project, id_taken: bool = False
) -> RegistryDecision[Project]:
    if (refusal := _owner_only(actor)) is not None:
        return refusal
    if is_blank(project.id) or is_blank(project.title) or is_blank(project.area):
        return Rejected(RejectionCode.EMPTY_TEXT, "A project needs an id, a title and an area.")
    if id_taken:
        return Rejected(RejectionCode.ALREADY_EXISTS, "That project already exists.")
    event = Event(
        EventType.ITEM_CREATED, project.id, actor, {"kind": "project", "title": project.title}
    )
    return Created(project, (event,))


def decide_create_epic(
    actor: Actor,
    epic: Epic,
    project_exists: bool,
    id_taken: bool = False,
    registrar: AgentProfile | None = None,
) -> RegistryDecision[Epic]:
    """The owner creates epics anywhere; the orchestrator only in the projects it holds."""
    if effective_kind(actor) is not ActorKind.OWNER:
        if not holds_orchestrator_profile(actor, registrar):
            return Rejected(RejectionCode.NOT_PERMITTED, "Only the owner or the orchestrator.")
        assert registrar is not None
        if epic.project_id not in registrar.allowed_project_ids:
            return Rejected(RejectionCode.OUT_OF_SCOPE, "That project is outside your scope.")
    if is_blank(epic.id) or is_blank(epic.title):
        return Rejected(RejectionCode.EMPTY_TEXT, "An epic needs an id and a title.")
    if not project_exists:
        return Rejected(RejectionCode.NOT_FOUND, f"No project {epic.project_id}.")
    if id_taken:
        return Rejected(RejectionCode.ALREADY_EXISTS, "That epic already exists.")
    event = Event(
        EventType.ITEM_CREATED,
        epic.id,
        actor,
        {"kind": "epic", "title": epic.title, "project": epic.project_id},
    )
    return Created(epic, (event,))


def refuse_reserved_id(agent_id: str) -> Rejected | None:
    """Every way an agent gets a profile asks this first."""
    if agent_id in _RESERVED_IDS:
        return Rejected(RejectionCode.FIELD_NOT_ALLOWED, "That agent id is reserved.")
    return None


def decide_register_agent(
    actor: Actor,
    profile: AgentProfile,
    registrar: AgentProfile | None = None,
    id_taken: bool = False,
) -> RegistryDecision[AgentProfile]:
    """The owner registers any profile; the orchestrator an `agent` profile within its own scope.

    `registrar` is the acting orchestrator's own stored profile (the use case loads it).
    """
    scoped = effective_kind(actor) is not ActorKind.OWNER
    if scoped and not holds_orchestrator_profile(actor, registrar):
        return Rejected(RejectionCode.NOT_PERMITTED, "Only the owner or the orchestrator.")
    if is_blank(profile.id):
        return Rejected(RejectionCode.EMPTY_TEXT, "An agent needs an id.")
    if (reserved := refuse_reserved_id(profile.id)) is not None:
        return reserved
    if profile.kind not in (ActorKind.AGENT, ActorKind.ORCHESTRATOR) or profile.queue_limit < 1:
        return Rejected(
            RejectionCode.FIELD_NOT_ALLOWED,
            "A profile describes an agent or the orchestrator, with a queue of at least one.",
        )
    payload: dict[str, object] = {"kind": profile.kind.value, "queue_limit": profile.queue_limit}
    if registrar is not None and scoped:
        if profile.kind is not ActorKind.AGENT:
            return Rejected(
                RejectionCode.FIELD_NOT_ALLOWED, "The orchestrator registers agent profiles only."
            )
        if not (
            profile.allowed_project_ids <= registrar.allowed_project_ids
            and profile.allowed_task_types <= registrar.allowed_task_types
            and profile.queue_limit <= registrar.queue_limit
        ):
            return Rejected(
                RejectionCode.OUT_OF_SCOPE,
                "A profile cannot hold a project, task type or queue its registrar does not hold.",
            )
        payload["registered_by_scope"] = True
    if id_taken:
        return Rejected(RejectionCode.ALREADY_EXISTS, "That agent already exists.")
    event = Event(EventType.AGENT_REGISTERED, profile.id, actor, payload)
    return Created(profile, (event,))
