"""sub_brand_admin above a new manager role; round-robin cursor on sub_brands

Revision ID: 0006
Revises: 0005

The old `manager` (owner of a sub-brand) becomes `sub_brand_admin`. A new `manager` role sits
between it and `receptionist`; nobody holds it after the upgrade.
"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = '0006'
down_revision: str | Sequence[str] | None = '0005'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

NEW_ROLES = ('super_admin', 'admin', 'sub_brand_admin', 'manager', 'receptionist')
OLD_ROLES = ('super_admin', 'admin', 'manager', 'receptionist')


def _retype_role(to: tuple[str, ...], mapping: str) -> None:
    # Swap the enum type in one transaction (ADD VALUE can't be used and then relied on in the
    # same transaction), same approach as 0005.
    op.execute("ALTER TYPE user_role RENAME TO user_role_old")
    postgresql.ENUM(*to, name='user_role').create(op.get_bind())
    op.execute(f"ALTER TABLE users ALTER COLUMN role TYPE user_role USING ({mapping})::user_role")
    op.execute("DROP TYPE user_role_old")


def upgrade() -> None:
    _retype_role(NEW_ROLES, "CASE role::text WHEN 'manager' THEN 'sub_brand_admin' ELSE role::text END")
    op.add_column('sub_brands', sa.Column('last_assigned_user_id', postgresql.UUID(as_uuid=True), nullable=True))
    op.create_foreign_key('sub_brands_last_assigned_user_id_fkey', 'sub_brands', 'users',
                          ['last_assigned_user_id'], ['id'], ondelete='SET NULL')


def downgrade() -> None:
    op.drop_constraint('sub_brands_last_assigned_user_id_fkey', 'sub_brands', type_='foreignkey')
    op.drop_column('sub_brands', 'last_assigned_user_id')
    # New-style managers have no equivalent in the old model; they become receptionists.
    _retype_role(OLD_ROLES, """CASE role::text WHEN 'manager' THEN 'receptionist'
        WHEN 'sub_brand_admin' THEN 'manager' ELSE role::text END""")
