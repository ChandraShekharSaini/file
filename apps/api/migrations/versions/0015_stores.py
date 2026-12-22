"""store (city) on managers and leads

Revision ID: 0015
Revises: 0014

Both are nullable: existing managers have no store until an admin sets one, and existing leads stay unset.
"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = '0015'
down_revision: str | Sequence[str] | None = '0014'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    for table in ('users', 'leads'):
        op.add_column(table, sa.Column('store', sa.String(16), nullable=True))
        op.create_check_constraint(f'ck_{table}_store', table, "store IN ('Hyderabad', 'Bangalore')")


def downgrade() -> None:
    for table in ('users', 'leads'):
        op.drop_constraint(f'ck_{table}_store', table, type_='check')
        op.drop_column(table, 'store')
