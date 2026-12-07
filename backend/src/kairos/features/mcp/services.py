"""The use cases the tools call, read lazily: they are built when the app starts, not before."""

from dataclasses import dataclass

from kairos.adapters.runtime import NewId
from kairos.features.access.service import AccessService
from kairos.features.registry.queries import RegistryQueries
from kairos.features.registry.service import RegistryService
from kairos.features.tasks.queries import TaskQueries
from kairos.features.tasks.service import TaskService


@dataclass(frozen=True)
class McpServices:
    tasks: TaskService
    registry: RegistryService
    queries: TaskQueries
    registry_queries: RegistryQueries
    access: AccessService
    new_id: NewId
