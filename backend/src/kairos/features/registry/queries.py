"""Reading projects and agent profiles, filtered by what the actor may see (design §6.9).

The rule is `domain/visibility.py`; this module only loads the facts it needs (the actor's own
stored profile) and applies it. A profile holds no secret: tokens are not part of it.
"""

from collections.abc import Sequence
from datetime import datetime

from sqlalchemy import Engine

from kairos.adapters.db.engine import read_connection
from kairos.domain.actor import Actor, ActorKind, AgentProfile
from kairos.domain.events import EventType
from kairos.domain.registry import Epic, Project
from kairos.domain.visibility import can_view_profile, can_view_project
from kairos.features.history.log import latest_times
from kairos.features.registry.repository import RegistryRepository

_AGENT_KINDS = frozenset({ActorKind.AGENT, ActorKind.ORCHESTRATOR})


class RegistryQueries:
    def __init__(self, engine: Engine) -> None:
        self._engine = engine

    def list_projects(self, actor: Actor) -> list[Project]:
        with read_connection(self._engine) as conn:
            registry = RegistryRepository(conn)
            own = _own_profile(registry, actor)
            return [p for p in registry.list_projects() if can_view_project(actor, p.id, own)]

    def list_epics(self, actor: Actor, project_id: str | None = None) -> list[Epic]:
        with read_connection(self._engine) as conn:
            registry = RegistryRepository(conn)
            own = _own_profile(registry, actor)
            epics = registry.list_epics(project_id)
            return [e for e in epics if can_view_project(actor, e.project_id, own)]

    def proposal_times(self, actor: Actor, project_ids: Sequence[str]) -> dict[str, datetime]:
        """When each project was last proposed about."""
        if actor.kind is not ActorKind.OWNER:
            return {}
        with read_connection(self._engine) as conn:
            return latest_times(conn, EventType.PROJECT_PROPOSED, project_ids)

    def list_agents(self, actor: Actor) -> list[AgentProfile]:
        with read_connection(self._engine) as conn:
            registry = RegistryRepository(conn)
            return [a for a in registry.list_agents() if can_view_profile(actor, a)]


def _own_profile(registry: RegistryRepository, actor: Actor) -> AgentProfile | None:
    """A fact for the rule: the actor's own stored profile, if it has one."""
    return registry.get_agent(actor.id) if actor.kind in _AGENT_KINDS else None
