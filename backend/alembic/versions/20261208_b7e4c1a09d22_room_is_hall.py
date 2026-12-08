"""rooms can be halls

Revision ID: b7e4c1a09d22
Revises: 3c5e51bbf806
Create Date: 2026-12-08 23:10:00.000000

"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op


revision: str = "b7e4c1a09d22"
down_revision: str | None = "3c5e51bbf806"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    with op.batch_alter_table("rooms", schema=None) as batch_op:
        batch_op.add_column(sa.Column("is_hall", sa.Boolean(), nullable=False, server_default=sa.false()))


def downgrade() -> None:
    with op.batch_alter_table("rooms", schema=None) as batch_op:
        batch_op.drop_column("is_hall")
