"""plan limits per brand: sub-brands, store locations and managers per store

Revision ID: 0017
Revises: 0016

Every brand starts on the standard plan (2 / 2 / 5). A super admin raises a brand's numbers after a sale.
Brands already above a number keep what they have; they just can't add more.
"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = '0017'
down_revision: str | Sequence[str] | None = '0016'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

COLUMNS = (('max_sub_brands', '2'), ('max_stores', '2'), ('max_people_per_store', '5'))


def upgrade() -> None:
    for name, default in COLUMNS:
        op.add_column('brands', sa.Column(name, sa.Integer(), nullable=False, server_default=default))


def downgrade() -> None:
    for name, _ in reversed(COLUMNS):
        op.drop_column('brands', name)
