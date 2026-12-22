"""Reading the log as a whole: it spans every project, so it is the owner's."""

from datetime import datetime

from sqlalchemy import Engine

from kairos.adapters.db.engine import read_connection
from kairos.domain.actor import Actor, ActorKind
from kairos.domain.decision import Rejected, RejectionCode
from kairos.domain.events import EventType
from kairos.features.history.log import EventRecord, recent_events
from kairos.features.history.verify import VerifyResult, verify_chain


class HistoryQueries:
    def __init__(self, engine: Engine) -> None:
        self._engine = engine

    def recent(
        self, actor: Actor, *, type: EventType | None, since: datetime | None, limit: int
    ) -> list[EventRecord]:
        if actor.kind is not ActorKind.OWNER:
            return []
        with read_connection(self._engine) as conn:
            return recent_events(conn, type=type, since=since, limit=limit)

    def check(self, actor: Actor) -> VerifyResult | Rejected:
        """Recompute the chain, like the local command. The owner only."""
        if actor.kind is not ActorKind.OWNER:
            return Rejected(RejectionCode.NOT_PERMITTED, "Only the owner checks the history.")
        with read_connection(self._engine) as conn:
            return verify_chain(conn)
