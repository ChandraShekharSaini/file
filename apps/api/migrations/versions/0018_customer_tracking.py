"""optional email, notes, extra phone numbers, visits (attended by), events and the import channel

Revision ID: 0018
Revises: 0017
"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = '0018'
down_revision: str | Sequence[str] | None = '0017'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

UUID = postgresql.UUID(as_uuid=True)


def upgrade() -> None:
    op.create_table(
        'events',
        sa.Column('id', UUID, primary_key=True),
        sa.Column('brand_id', UUID, sa.ForeignKey('brands.id', ondelete='RESTRICT'), nullable=False),
        sa.Column('sub_brand_id', UUID, sa.ForeignKey('sub_brands.id', ondelete='RESTRICT'), nullable=False),
        sa.Column('name', sa.String(120), nullable=False),
        sa.Column('venue', sa.String(200), nullable=True),
        sa.Column('starts_on', sa.Date(), nullable=True),
        sa.Column('ends_on', sa.Date(), nullable=True),
        sa.Column('is_active', sa.Boolean(), server_default=sa.true(), nullable=False),
        sa.Column('created_by', UUID, sa.ForeignKey('users.id', ondelete='RESTRICT'), nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.CheckConstraint('ends_on IS NULL OR starts_on IS NULL OR ends_on >= starts_on', name='ck_events_dates'),
    )
    op.create_index('ix_events_sub_brand_id', 'events', ['sub_brand_id'])
    op.create_index('ix_events_brand_id', 'events', ['brand_id'])
    op.create_index('uq_events_sub_brand_name_lower', 'events', ['sub_brand_id', sa.text('lower(name)')], unique=True)

    op.alter_column('leads', 'email', existing_type=sa.String(320), nullable=True)
    # Blank emails already stored (if any) must become NULL, or they would all match each other.
    op.execute("UPDATE leads SET email = NULL WHERE btrim(email) = ''")
    op.add_column('leads', sa.Column('notes', sa.Text(), nullable=True))
    op.add_column('leads', sa.Column('event_id', UUID, sa.ForeignKey('events.id', ondelete='RESTRICT'), nullable=True))
    op.add_column('leads', sa.Column('attended_by_id', UUID, sa.ForeignKey('users.id', ondelete='RESTRICT'), nullable=True))
    op.create_index('ix_leads_event_id', 'leads', ['event_id'])
    op.drop_constraint('ck_leads_channel', 'leads', type_='check')
    op.create_check_constraint('ck_leads_channel', 'leads', "channel IN ('walk_in', 'phone', 'import')")

    op.create_table(
        'lead_phones',
        sa.Column('id', UUID, primary_key=True),
        sa.Column('lead_id', UUID, sa.ForeignKey('leads.id', ondelete='CASCADE'), nullable=False),
        sa.Column('phone', sa.String(32), nullable=False),
        sa.Column('position', sa.Integer(), nullable=False),
    )
    op.create_index('ix_lead_phones_lead_id', 'lead_phones', ['lead_id'])
    op.create_index('ix_lead_phones_phone', 'lead_phones', ['phone'])
    op.create_index('uq_lead_phones_lead_phone', 'lead_phones', ['lead_id', 'phone'], unique=True)

    op.create_table(
        'lead_visits',
        sa.Column('id', UUID, primary_key=True),
        sa.Column('lead_id', UUID, sa.ForeignKey('leads.id', ondelete='CASCADE'), nullable=False),
        sa.Column('attended_by_id', UUID, sa.ForeignKey('users.id', ondelete='RESTRICT'), nullable=False),
        sa.Column('recorded_by_id', UUID, sa.ForeignKey('users.id', ondelete='RESTRICT'), nullable=False),
        sa.Column('note', sa.String(500), nullable=True),
        sa.Column('visited_at', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_index('ix_lead_visits_lead_id_visited_at', 'lead_visits', ['lead_id', 'visited_at'])


def downgrade() -> None:
    op.drop_table('lead_visits')
    op.drop_table('lead_phones')
    # Imported leads cannot be represented by the old constraint; they become phone enquiries.
    op.execute("UPDATE leads SET channel = 'phone' WHERE channel = 'import'")
    op.drop_constraint('ck_leads_channel', 'leads', type_='check')
    op.create_check_constraint('ck_leads_channel', 'leads', "channel IN ('walk_in', 'phone')")
    op.drop_index('ix_leads_event_id', table_name='leads')
    op.drop_column('leads', 'attended_by_id')
    op.drop_column('leads', 'event_id')
    op.drop_column('leads', 'notes')
    # Leads without an email cannot go back to NOT NULL without inventing one.
    op.execute("UPDATE leads SET email = '' WHERE email IS NULL")
    op.alter_column('leads', 'email', existing_type=sa.String(320), nullable=False)
    op.drop_table('events')
