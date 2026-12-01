"""Reading projects and agent profiles, filtered by what the actor may see (design §6.9)."""

from sqlalchemy import Engine

from kairos.domain.actor import Actor, ActorKind, AgentProfile
from kairos.domain.registry import Project, is_plain_orchestrator
from kairos.features.registry.repository import RegistryRepository

_AGENT_KINDS = frozenset({ActorKind.AGENT, ActorKind.ORCHESTRATOR})


class RegistryQueries:
    """The owner and the orchestrator session see the whole registry; an agent (and a subagent
    acting for the orchestrator) sees its own profile and the projects it may work on. A profile
    holds no secret: tokens are not part of it."""

    def __init__(self, engine: Engine) -> None:
        self._engine = engine

    def list_projects(self, actor: Actor) -> list[Project]:
        with self._engine.connect() as conn:
            registry = RegistryRepository(conn)
            if _sees_everything(actor):
                return registry.list_projects()
            profile = _own_profile(registry, actor)
            if profile is None:
                return []
            return [p for p in registry.list_projects() if p.id in profile.allowed_project_ids]

    def list_agents(self, actor: Actor) -> list[AgentProfile]:
        with self._engine.connect() as conn:
            registry = RegistryRepository(conn)
            if _sees_everything(actor):
                return registry.list_agents()
            profile = _own_profile(registry, actor)
            return [] if profile is None else [profile]


def _sees_everything(actor: Actor) -> bool:
    return actor.kind is ActorKind.OWNER or is_plain_orchestrator(actor)


def _own_profile(registry: RegistryRepository, actor: Actor) -> AgentProfile | None:
    if actor.kind not in _AGENT_KINDS:
        return None
    return registry.get_agent(actor.id)
