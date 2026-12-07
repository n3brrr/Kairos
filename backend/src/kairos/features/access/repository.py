"""Storing access requests. Works inside the caller's transaction, never commits."""

from datetime import datetime

from sqlalchemy import Connection, RowMapping, literal_column, select, update

from kairos.adapters.db.schema import access_requests, task_types
from kairos.domain.access import EXPIRES_AFTER, AccessKind, AccessRequest, AccessState
from kairos.domain.actor import ActorKind


def _request(row: RowMapping) -> AccessRequest:
    return AccessRequest(
        id=row["id"],
        kind=AccessKind(row["kind"]),
        agent_id=row["agent_id"],
        agent_kind=ActorKind(row["agent_kind"]),
        task_types=frozenset(row["task_types"]),
        project_ids=frozenset(row["project_ids"]),
        requested_at=datetime.fromisoformat(row["requested_at"]),
        token_hash=row["token_hash"],
        state=AccessState(row["state"]),
        note=row["note"],
    )


class AccessRepository:
    def __init__(self, conn: Connection) -> None:
        self._conn = conn

    def add(self, request: AccessRequest) -> None:
        self._conn.execute(
            access_requests.insert().values(
                id=request.id,
                kind=request.kind.value,
                agent_id=request.agent_id,
                agent_kind=request.agent_kind.value,
                task_types=sorted(request.task_types),
                project_ids=sorted(request.project_ids),
                token_hash=request.token_hash,
                state=request.state.value,
                note=request.note,
                requested_at=request.requested_at.isoformat(),
            )
        )

    def get(self, request_id: str) -> AccessRequest | None:
        found = self._conn.execute(
            select(access_requests).where(access_requests.c.id == request_id)
        )
        row = found.mappings().first()
        return _request(row) if row is not None else None

    def pending(self) -> list[AccessRequest]:
        """Every request still marked pending, oldest first; the caller filters the expired."""
        rows = self._conn.execute(
            select(access_requests)
            .where(access_requests.c.state == AccessState.PENDING.value)
            .order_by(literal_column("access_requests.rowid"))
        )
        return [_request(row) for row in rows.mappings()]

    def expire(self, now: datetime) -> None:
        """Close the enrolments that waited too long, freeing their ids. Timestamps are UTC ISO
        strings of one shape, so text order is time order."""
        self._conn.execute(
            update(access_requests)
            .where(
                access_requests.c.state == AccessState.PENDING.value,
                access_requests.c.kind == AccessKind.ENROL.value,
                access_requests.c.requested_at <= (now - EXPIRES_AFTER).isoformat(),
            )
            .values(state=AccessState.EXPIRED.value)
        )

    def record(self, request: AccessRequest) -> None:
        """Store the owner's decision: only the state and the note ever change."""
        self._conn.execute(
            update(access_requests)
            .where(access_requests.c.id == request.id)
            .values(state=request.state.value, note=request.note)
        )

    def known_task_types(self) -> frozenset[str]:
        return frozenset(self._conn.execute(select(task_types.c.name)).scalars())
