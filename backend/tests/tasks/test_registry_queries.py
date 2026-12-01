"""What each kind of actor may read of the registry: projects and agent profiles."""

from kairos.domain.actor import Actor, ActorKind
from kairos.domain.registry import Project
from kairos.domain.status import ProjectStatus
from kairos.features.registry.queries import RegistryQueries

from .support import Env

OWNER = Actor(ActorKind.OWNER, "owner")


def _ids(items: list[Project]) -> list[str]:
    return [item.id for item in items]


def test_the_owner_sees_every_project_and_every_profile(env: Env):
    queries = RegistryQueries(env.engine)
    assert _ids(queries.list_projects(OWNER)) == ["p1", "p2"]
    assert [a.id for a in queries.list_agents(OWNER)] == ["a1", "a2", "o1"]


def test_the_orchestrator_session_sees_everything_too(env: Env):
    queries = RegistryQueries(env.engine)
    orchestrator = Actor(ActorKind.ORCHESTRATOR, "o1")
    assert _ids(queries.list_projects(orchestrator)) == ["p1", "p2"]
    assert [a.id for a in queries.list_agents(orchestrator)] == ["a1", "a2", "o1"]


def test_a_subagent_of_the_orchestrator_reads_what_its_session_reads(env: Env):
    queries = RegistryQueries(env.engine)
    subagent = Actor(ActorKind.ORCHESTRATOR, "o1", via="reviewer")
    assert _ids(queries.list_projects(subagent)) == ["p1", "p2"]
    assert [a.id for a in queries.list_agents(subagent)] == ["a1", "a2", "o1"]


def test_an_agent_sees_its_own_profile_and_the_projects_it_may_work_on(env: Env):
    queries = RegistryQueries(env.engine)
    agent = Actor(ActorKind.AGENT, "a1")
    assert _ids(queries.list_projects(agent)) == ["p1"]
    assert [a.id for a in queries.list_agents(agent)] == ["a1"]


def test_an_agent_never_sees_another_agents_profile(env: Env):
    queries = RegistryQueries(env.engine)
    assert "a1" not in [a.id for a in queries.list_agents(Actor(ActorKind.AGENT, "a2"))]


def test_an_agent_with_no_stored_profile_sees_nothing(env: Env):
    queries = RegistryQueries(env.engine)
    ghost = Actor(ActorKind.AGENT, "ghost")
    assert queries.list_projects(ghost) == []
    assert queries.list_agents(ghost) == []


def test_the_system_actor_sees_nothing(env: Env):
    queries = RegistryQueries(env.engine)
    system = Actor(ActorKind.SYSTEM, "system")
    assert queries.list_projects(system) == []
    assert queries.list_agents(system) == []


def test_a_project_the_owner_archives_is_still_listed(env: Env):
    env.registry.change_project_status(OWNER, "p2", ProjectStatus.ARCHIVED)
    projects = RegistryQueries(env.engine).list_projects(OWNER)
    assert [(p.id, p.status.value) for p in projects] == [("p1", "active"), ("p2", "archived")]
