"""Every write the orchestrator holds and an agent does not, for each kind of caller.

The expected answers are written by hand (design: a subagent token "can never run an orchestrator
action"). `ORCH_VIA` is the orchestrator's subagent: same id and profile, `via` set.
"""

from collections.abc import Callable

import pytest

from kairos.domain.actor import Actor, ActorKind, AgentProfile
from kairos.domain.approval import decide_move_task
from kairos.domain.assignment import decide_assign, decide_unassign
from kairos.domain.changes import decide_add_dependency, decide_remove_dependency
from kairos.domain.decision import Allowed, Rejected, RejectionCode
from kairos.domain.gates import GateContext
from kairos.domain.model import Task, TaskType
from kairos.domain.proposals import (
    Proposed,
    decide_propose_open_project,
    decide_propose_project_status,
)
from kairos.domain.registry import (
    Created,
    Epic,
    Project,
    decide_create_epic,
    decide_register_agent,
)
from kairos.domain.status import ProjectStatus, Status

OWNER = Actor(ActorKind.OWNER, "owner")
ORCH = Actor(ActorKind.ORCHESTRATOR, "o1")
ORCH_VIA = Actor(ActorKind.ORCHESTRATOR, "o1", via="reviewer")
AGENT = Actor(ActorKind.AGENT, "a1")
AGENT_VIA = Actor(ActorKind.AGENT, "a1", via="helper")
ACTORS = {
    "owner": OWNER,
    "orch": ORCH,
    "orch_via": ORCH_VIA,
    "agent": AGENT,
    "agent_via": AGENT_VIA,
}

O1 = AgentProfile("o1", ActorKind.ORCHESTRATOR, frozenset({"bug"}), frozenset({"p1"}), 3)
A9 = AgentProfile("a9", ActorKind.AGENT, frozenset({"bug"}), frozenset({"p1"}), 1)
CTX = GateContext(TaskType("bug", frozenset()), frozenset(), frozenset())


def _task(**changes: object) -> Task:
    return Task("t1", "T", "bug", "p1", "owner", **changes)  # type: ignore[arg-type]


def _registrar(actor: Actor) -> AgentProfile | None:
    """What the use case loads: the stored profile of an acting orchestrator, nothing else."""
    return O1 if actor.kind is ActorKind.ORCHESTRATOR else None


def _triage(actor: Actor) -> object:
    return decide_move_task(_task(status=Status.PROPOSED), actor, Status.BACKLOG, CTX, None)


def _assign(actor: Actor) -> object:
    return decide_assign(_task(status=Status.READY), actor, A9, 0)


def _unassign(actor: Actor) -> object:
    return decide_unassign(_task(status=Status.READY, assignee="a9"), actor, "reassigning")


def _add_dependency(actor: Actor) -> object:
    graph = {"t1": frozenset[str](), "t2": frozenset[str]()}
    return decide_add_dependency(_task(), actor, "t2", graph)


def _remove_dependency(actor: Actor) -> object:
    return decide_remove_dependency(_task(blocked_by=frozenset({"t2"})), actor, "t2")


def _create_epic(actor: Actor) -> object:
    return decide_create_epic(actor, Epic("e1", "p1", "Epic"), True, False, _registrar(actor))


def _register_agent(actor: Actor) -> object:
    return decide_register_agent(actor, A9, _registrar(actor), False)


def _propose_project(actor: Actor) -> object:
    project = Project("p9", "New", "Personal")
    return decide_propose_open_project(
        actor, project, "Opens it.", ("README.md",), False, False, _registrar(actor)
    )


def _propose_status(actor: Actor) -> object:
    return decide_propose_project_status(
        actor,
        Project("p1", "Kairos", "Dev"),
        "p1",
        ProjectStatus.PAUSED,
        "Pauses it.",
        ("README.md",),
        False,
        _registrar(actor),
    )


# action -> who may do it (the owner never proposes: it acts directly, design §6.6)
ACTIONS: dict[str, tuple[Callable[[Actor], object], set[str]]] = {
    "triage": (_triage, {"owner", "orch"}),
    "assign": (_assign, {"owner", "orch"}),
    "unassign": (_unassign, {"owner", "orch"}),
    "add_dependency": (_add_dependency, {"owner", "orch"}),
    "remove_dependency": (_remove_dependency, {"owner", "orch"}),
    "create_epic": (_create_epic, {"owner", "orch"}),
    "register_agent": (_register_agent, {"owner", "orch"}),
    "propose_project": (_propose_project, {"orch"}),
    "propose_project_status": (_propose_status, {"orch"}),
}


@pytest.mark.parametrize("action", ACTIONS)
@pytest.mark.parametrize("who", ACTORS)
def test_only_the_session_holds_an_orchestrator_write(action: str, who: str):
    decide, allowed_for = ACTIONS[action]
    result = decide(ACTORS[who])
    if who in allowed_for:
        assert isinstance(result, Allowed | Created | Proposed), (action, who, result)
    else:
        assert isinstance(result, Rejected), (action, who, result)
        assert result.code is RejectionCode.NOT_PERMITTED, (action, who, result)
