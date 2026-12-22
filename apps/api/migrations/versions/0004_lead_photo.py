"""visitor photo

Revision ID: 0004
Revises: 0003
"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = '0004'
down_revision: str | Sequence[str] | None = '0003'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        'lead_photos',
        sa.Column('id', postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column('content_type', sa.String(length=32), nullable=False),
        sa.Column('data', sa.LargeBinary(), nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.add_column('leads', sa.Column('photo_id', postgresql.UUID(as_uuid=True), nullable=True))
    op.create_foreign_key('leads_photo_id_fkey', 'leads', 'lead_photos', ['photo_id'], ['id'], ondelete='RESTRICT')


def downgrade() -> None:
    op.drop_constraint('leads_photo_id_fkey', 'leads', type_='foreignkey')
    op.drop_column('leads', 'photo_id')
    op.drop_table('lead_photos')
