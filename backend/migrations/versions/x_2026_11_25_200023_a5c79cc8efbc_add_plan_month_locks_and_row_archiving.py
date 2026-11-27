"""add plan month locks and row archive timestamp

Revision ID: a5c79cc8efbc
Revises: 71b239c9f2d8
Create Date: 2026-11-25 20:00:23.428737

"""

from typing import TYPE_CHECKING

import sqlalchemy as sa
from alembic import op

if TYPE_CHECKING:
    from collections.abc import Sequence

revision: str = "a5c79cc8efbc"
down_revision: str | Sequence[str] | None = "71b239c9f2d8"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "plan_month_lock", sa.Column("month", sa.String(), nullable=False), sa.PrimaryKeyConstraint("month")
    )
    op.add_column("plan_line", sa.Column("archived_at", sa.DateTime(), nullable=True))


def downgrade() -> None:
    op.drop_column("plan_line", "archived_at")
    op.drop_table("plan_month_lock")
