"""Access requests: an agent asks, the owner decides (slice 6 design §1).

Revision ID: 0005
Revises: 0004
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0005"
down_revision: str | None = "0004"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "access_requests",
        sa.Column("id", sa.Text(), primary_key=True),
        sa.Column("kind", sa.Text(), nullable=False),
        sa.Column("agent_id", sa.Text(), nullable=False),
        sa.Column("agent_kind", sa.Text(), nullable=False),
        sa.Column("task_types", sa.JSON(), nullable=False),
        sa.Column("project_ids", sa.JSON(), nullable=False),
        sa.Column("token_hash", sa.Text()),
        sa.Column("state", sa.Text(), nullable=False),
        sa.Column("note", sa.Text()),
        sa.Column("requested_at", sa.Text(), nullable=False),
    )
    op.create_index(
        "one_pending_access_request_per_agent",
        "access_requests",
        ["agent_id"],
        unique=True,
        sqlite_where=sa.text("state = 'pending'"),
    )


def downgrade() -> None:
    op.drop_index("one_pending_access_request_per_agent", "access_requests")
    op.drop_table("access_requests")
