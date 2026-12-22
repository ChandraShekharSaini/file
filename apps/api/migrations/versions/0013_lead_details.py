"""lead details: channel, enquiry fields, status, assignment method and values

Revision ID: 0013
Revises: 0012
"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = '0013'
down_revision: str | Sequence[str] | None = '0012'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

_COLUMNS = (
    ('location', sa.String(200)), ('lead_source', sa.String(40)), ('customer_type', sa.String(16)),
    ('project_stage', sa.String(40)), ('product_category', sa.String(40)), ('status', sa.String(16)),
    ('assignment_method', sa.String(24)), ('quotation_value', sa.Numeric(12, 2)),
    ('order_value', sa.Numeric(12, 2)), ('drawing_link', sa.String(2048)),
)


def upgrade() -> None:
    op.add_column('leads', sa.Column('channel', sa.String(16), nullable=False, server_default='walk_in'))
    for name, type_ in _COLUMNS:
        op.add_column('leads', sa.Column(name, type_, nullable=True))
    # Set after adding, so existing leads stay NULL ("not tracked") and don't count as workload.
    op.alter_column('leads', 'status', server_default='new')
    op.create_check_constraint('ck_leads_channel', 'leads', "channel IN ('walk_in', 'phone')")
    op.create_check_constraint('ck_leads_status', 'leads', "status IN ('new', 'in_progress', 'won', 'lost')")
    op.create_check_constraint('ck_leads_quotation_value', 'leads', 'quotation_value >= 0')
    op.create_check_constraint('ck_leads_order_value', 'leads', 'order_value >= 0')


def downgrade() -> None:
    for name in ('ck_leads_channel', 'ck_leads_status', 'ck_leads_quotation_value', 'ck_leads_order_value'):
        op.drop_constraint(name, 'leads', type_='check')
    for name, _ in _COLUMNS:
        op.drop_column('leads', name)
    op.drop_column('leads', 'channel')
