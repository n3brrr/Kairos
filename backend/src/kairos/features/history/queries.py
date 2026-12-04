"""Reading the log as a whole: it spans every project, so it is the owner's."""

from datetime import datetime

from sqlalchemy import Engine

from kairos.domain.actor import Actor, ActorKind
from kairos.domain.events import EventType
from kairos.features.history.log import EventRecord, recent_events


class HistoryQueries:
    def __init__(self, engine: Engine) -> None:
        self._engine = engine

    def recent(
        self, actor: Actor, *, type: EventType | None, since: datetime | None, limit: int
    ) -> list[EventRecord]:
        if actor.kind is not ActorKind.OWNER:
            return []
        with self._engine.connect() as conn:
            return recent_events(conn, type=type, since=since, limit=limit)
