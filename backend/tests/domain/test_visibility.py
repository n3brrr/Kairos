from dataclasses import replace

from kairos.domain.actor import Actor, ActorKind, AgentProfile
from kairos.domain.model import Task
from kairos.domain.status import Status
from kairos.domain.visibility import can_view_profile, can_view_project, can_view_task


def _task(**changes: object) -> Task:
    base = Task(
        id="t1",
        title="T",
        type="bug",
        project_id="p1",
        created_by="owner",
        status=Status.READY,
        assignee="a1",
    )
    return replace(base, **changes)  # type: ignore[arg-type]


def test_owner_and_orchestrator_see_every_task():
    for kind in (ActorKind.OWNER, ActorKind.ORCHESTRATOR):
        assert can_view_task(Actor(kind, "x"), _task())
        assert can_view_task(Actor(kind, "x"), _task(assignee=None))


def test_an_agent_sees_what_it_carries_or_proposed():
    agent = Actor(ActorKind.AGENT, "a1")
    assert can_view_task(agent, _task(assignee="a1"))
    assert can_view_task(agent, _task(assignee=None, created_by="a1", status=Status.PROPOSED))


def test_an_agent_does_not_see_other_agents_tasks():
    other = Actor(ActorKind.AGENT, "a2")
    assert not can_view_task(other, _task(assignee="a1"))
    assert not can_view_task(other, _task(assignee=None))


def test_the_creator_loses_sight_of_a_task_another_agent_now_carries():
    # Design §6.9: an agent does not see the content of other agents' tasks.
    creator = Actor(ActorKind.AGENT, "a1")
    handed_over = _task(assignee="a2", created_by="a1", status=Status.IN_PROGRESS)
    assert not can_view_task(creator, handed_over)
    assert can_view_task(Actor(ActorKind.AGENT, "a2"), handed_over)
    # Still its own while it is only a proposal or nobody carries it.
    assert can_view_task(creator, _task(assignee=None, created_by="a1", status=Status.BACKLOG))


def test_the_system_actor_sees_nothing_yet():
    assert not can_view_task(Actor(ActorKind.SYSTEM, "sys"), _task())


# --- the registry: projects and agent profiles ---------------------------------------------

_A1 = AgentProfile("a1", ActorKind.AGENT, frozenset({"bug"}), frozenset({"p1"}))
_A2 = AgentProfile("a2", ActorKind.AGENT, frozenset({"bug"}), frozenset({"p2"}))
_OWNER = Actor(ActorKind.OWNER, "owner")
_ORCHESTRATOR = Actor(ActorKind.ORCHESTRATOR, "o1")
_SUBAGENT = Actor(ActorKind.ORCHESTRATOR, "o1", via="reviewer")
_O1 = AgentProfile("o1", ActorKind.ORCHESTRATOR, frozenset({"bug"}), frozenset({"p1"}))


def test_the_owner_and_the_orchestrator_session_see_the_whole_registry():
    for actor in (_OWNER, _ORCHESTRATOR):
        assert can_view_project(actor, "p9", None)
        assert can_view_profile(actor, _A1)


def test_an_agent_sees_only_the_projects_it_may_work_on_and_only_itself():
    agent = Actor(ActorKind.AGENT, "a1")
    assert can_view_project(agent, "p1", _A1)
    assert not can_view_project(agent, "p2", _A1)
    assert can_view_profile(agent, _A1)
    assert not can_view_profile(agent, _A2)


def test_a_subagent_of_the_orchestrator_is_treated_like_an_agent_here():
    assert can_view_project(_SUBAGENT, "p1", _O1)
    assert not can_view_project(_SUBAGENT, "p2", _O1)
    assert can_view_profile(_SUBAGENT, _O1)
    assert not can_view_profile(_SUBAGENT, _A1)


def test_an_actor_without_its_own_stored_profile_sees_no_project():
    assert not can_view_project(Actor(ActorKind.AGENT, "ghost"), "p1", None)


def test_someone_elses_profile_never_grants_projects():
    assert not can_view_project(Actor(ActorKind.AGENT, "a1"), "p2", _A2)


def test_the_system_actor_sees_nothing_of_the_registry():
    system = Actor(ActorKind.SYSTEM, "system")
    assert not can_view_project(system, "p1", _A1)
    assert not can_view_profile(system, _A1)
