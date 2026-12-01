"""Agent tokens: one row per token, stored as a hash (design: slice 4 §5.1).

Revision ID: 0004
Revises: 0003
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0004"
down_revision: str | None = "0003"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "agent_tokens",
        sa.Column("id", sa.Text(), primary_key=True),
        sa.Column("agent_id", sa.Text(), sa.ForeignKey("agents.id"), nullable=False),
        sa.Column("via", sa.Text()),
        sa.Column("token_hash", sa.Text(), nullable=False, unique=True),
        sa.Column("created_at", sa.Text(), nullable=False),
        sa.Column("last_used_at", sa.Text()),
        sa.Column("revoked_at", sa.Text()),
        sa.CheckConstraint("via IS NULL OR length(via) > 0", name="ck_agent_tokens_via"),
    )
    op.create_index(
        "one_active_token_per_agent_via",
        "agent_tokens",
        ["agent_id", sa.text("coalesce(via, '')")],
        unique=True,
        sqlite_where=sa.text("revoked_at IS NULL"),
    )


def downgrade() -> None:
    op.drop_index("one_active_token_per_agent_via", "agent_tokens")
    op.drop_table("agent_tokens")
