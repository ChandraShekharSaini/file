"""store locations per sub-brand, replacing the fixed Hyderabad / Bangalore list

Revision ID: 0016
Revises: 0015

users.store and leads.store keep holding the location's name. Every existing sub-brand gets the two
old stores as its locations, so existing managers and check-ins stay valid.
"""
import uuid
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = '0016'
down_revision: str | Sequence[str] | None = '0015'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    table = op.create_table(
        'sub_brand_locations',
        sa.Column('id', postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column('sub_brand_id', postgresql.UUID(as_uuid=True),
                  sa.ForeignKey('sub_brands.id', ondelete='CASCADE'), nullable=False),
        sa.Column('name', sa.String(80), nullable=False),
        sa.Column('address', sa.String(300), nullable=True),
        sa.Column('is_active', sa.Boolean(), server_default=sa.true(), nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_index('uq_sub_brand_locations_name_lower', 'sub_brand_locations',
                    ['sub_brand_id', sa.text('lower(name)')], unique=True)
    ids = op.get_bind().execute(sa.text('SELECT id FROM sub_brands')).scalars().all()
    rows = [{'id': uuid.uuid4(), 'sub_brand_id': i, 'name': name}
            for i in ids for name in ('Hyderabad', 'Bangalore')]
    if rows:
        op.bulk_insert(table, rows)
    for name in ('users', 'leads'):
        op.drop_constraint(f'ck_{name}_store', name, type_='check')
        op.alter_column(name, 'store', type_=sa.String(80))


def downgrade() -> None:
    # Stores other than the original two cannot be represented before this revision.
    for name in ('users', 'leads'):
        op.execute(f"UPDATE {name} SET store = NULL WHERE store NOT IN ('Hyderabad', 'Bangalore')")
        op.alter_column(name, 'store', type_=sa.String(16))
        op.create_check_constraint(f'ck_{name}_store', name, "store IN ('Hyderabad', 'Bangalore')")
    op.drop_table('sub_brand_locations')
