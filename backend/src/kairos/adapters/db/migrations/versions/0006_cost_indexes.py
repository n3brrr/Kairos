"""Indexes for the newest event of a task and for the evidence of a criterion (BOOT-075).

Revision ID: 0006
Revises: 0005
"""

from collections.abc import Sequence

from alembic import op

revision: str = "0006"
down_revision: str | None = "0005"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_index("ix_events_type_entity", "events", ["type", "entity_id", "seq"])
    op.create_index("ix_evidence_criterion", "evidence", ["task_id", "criterion_id", "position"])


def downgrade() -> None:
    op.drop_index("ix_evidence_criterion", "evidence")
    op.drop_index("ix_events_type_entity", "events")
