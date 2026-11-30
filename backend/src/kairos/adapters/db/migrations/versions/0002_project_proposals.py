"""Project proposals: what the orchestrator asks the owner about projects (ADR-0007).

Revision ID: 0002
Revises: 0001
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0002"
down_revision: str | None = "0001"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "project_proposals",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column("project_id", sa.Text(), nullable=False),
        sa.Column("kind", sa.Text(), nullable=False),
        sa.Column("requested_by", sa.Text(), nullable=False),
        sa.Column("via", sa.Text()),
        sa.Column("summary", sa.Text(), nullable=False),
        sa.Column("files", sa.JSON(), nullable=False),
        sa.Column("title", sa.Text()),
        sa.Column("area", sa.Text()),
        sa.Column("target_status", sa.Text()),
        sa.Column("state", sa.Text(), nullable=False),
        sa.Column("note", sa.Text()),
        sa.CheckConstraint("kind IN ('open_project', 'change_status')", name="ck_proposals_kind"),
        sa.CheckConstraint(
            "state IN ('pending', 'approved', 'rejected')", name="ck_proposals_state"
        ),
        sa.CheckConstraint(
            "target_status IS NULL OR target_status IN ('active', 'queued', 'paused', 'archived')",
            name="ck_proposals_target",
        ),
        sa.CheckConstraint(
            "(kind = 'open_project' AND title IS NOT NULL AND area IS NOT NULL"
            " AND target_status IS NULL)"
            " OR (kind = 'change_status' AND title IS NULL AND area IS NULL"
            " AND target_status IS NOT NULL)",
            name="ck_proposals_fields",
        ),
    )
    op.create_index(
        "one_pending_proposal_per_project",
        "project_proposals",
        ["project_id"],
        unique=True,
        sqlite_where=sa.text("state = 'pending'"),
    )


def downgrade() -> None:
    op.drop_index("one_pending_proposal_per_project", "project_proposals")
    op.drop_table("project_proposals")
