"""logo background colour for brands and sub-brands

Revision ID: 0009
Revises: 0008

A white (or very light) logo is invisible on a white tile, so admins can pick the backdrop colour.
"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0009"
down_revision: str | Sequence[str] | None = "0008"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("brands", sa.Column("logo_bg", sa.String(length=7), nullable=True))
    op.add_column("sub_brands", sa.Column("logo_bg", sa.String(length=7), nullable=True))


def downgrade() -> None:
    op.drop_column("sub_brands", "logo_bg")
    op.drop_column("brands", "logo_bg")
