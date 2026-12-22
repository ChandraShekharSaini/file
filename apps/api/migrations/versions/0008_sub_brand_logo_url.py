"""sub-brand logo url

Revision ID: 0008
Revises: 0007

Sub-brand admins supply a public https link to their logo; the browser fetches it from there.
"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0008"
down_revision: str | Sequence[str] | None = "0007"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("sub_brands", sa.Column("logo_url", sa.String(length=2048), nullable=True))


def downgrade() -> None:
    op.drop_column("sub_brands", "logo_url")
