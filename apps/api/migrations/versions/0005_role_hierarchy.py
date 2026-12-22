"""role hierarchy: super_admin > admin > manager > receptionist

Revision ID: 0005
Revises: 0004

Existing roles map as: admin -> super_admin (they could do everything, so keep that),
employee -> manager. Brand admins and receptionist placement are new and start empty.
"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = '0005'
down_revision: str | Sequence[str] | None = '0004'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

NEW_ROLES = ('super_admin', 'admin', 'manager', 'receptionist')
OLD_ROLES = ('admin', 'receptionist', 'employee')


def _retype_role(to: tuple[str, ...], mapping: str) -> None:
    # Swap the enum type in one transaction (ALTER TYPE ... ADD VALUE can't be used in the
    # same transaction that uses the new value).
    op.execute("ALTER TYPE user_role RENAME TO user_role_old")
    postgresql.ENUM(*to, name='user_role').create(op.get_bind())
    op.execute(f"ALTER TABLE users ALTER COLUMN role TYPE user_role USING ({mapping})::user_role")
    op.execute("DROP TYPE user_role_old")


def upgrade() -> None:
    _retype_role(NEW_ROLES, "CASE role::text WHEN 'admin' THEN 'super_admin' WHEN 'employee' THEN 'manager' ELSE role::text END")

    op.add_column('users', sa.Column('brand_id', postgresql.UUID(as_uuid=True), nullable=True))
    op.add_column('users', sa.Column('sub_brand_id', postgresql.UUID(as_uuid=True), nullable=True))
    op.create_foreign_key('users_brand_id_fkey', 'users', 'brands', ['brand_id'], ['id'], ondelete='RESTRICT')
    op.create_foreign_key('fk_users_sub_brand_id', 'users', 'sub_brands', ['sub_brand_id'], ['id'], ondelete='RESTRICT')
    op.create_index('ix_users_brand_id', 'users', ['brand_id'])
    op.create_index('ix_users_sub_brand_id', 'users', ['sub_brand_id'])

    op.create_table(
        'brand_admins',
        sa.Column('brand_id', postgresql.UUID(as_uuid=True), sa.ForeignKey('brands.id', ondelete='CASCADE'), primary_key=True),
        sa.Column('user_id', postgresql.UUID(as_uuid=True), sa.ForeignKey('users.id', ondelete='CASCADE'), primary_key=True),
    )
    op.create_index('ix_brand_admins_user_id', 'brand_admins', ['user_id'])

    # Managers belong to the brand of the sub-brand they run (earliest one if they span several).
    op.execute("""
        UPDATE users u SET brand_id = (
            SELECT sb.brand_id FROM sub_brands sb
            WHERE sb.assigned_user_id = u.id ORDER BY sb.created_at LIMIT 1)
        WHERE u.role = 'manager'
    """)
    # Unassigned managers: unambiguous only when the whole system has a single brand.
    op.execute("""
        UPDATE users SET brand_id = (SELECT id FROM brands)
        WHERE role = 'manager' AND brand_id IS NULL AND (SELECT count(*) FROM brands) = 1
    """)
    # Receptionists are left without a sub-brand on purpose: they see nothing until a
    # (super) admin or manager places them, rather than silently getting access to the wrong desk.


def downgrade() -> None:
    op.drop_index('ix_brand_admins_user_id', table_name='brand_admins')
    op.drop_table('brand_admins')
    op.drop_index('ix_users_sub_brand_id', table_name='users')
    op.drop_index('ix_users_brand_id', table_name='users')
    op.drop_constraint('fk_users_sub_brand_id', 'users', type_='foreignkey')
    op.drop_constraint('users_brand_id_fkey', 'users', type_='foreignkey')
    op.drop_column('users', 'sub_brand_id')
    op.drop_column('users', 'brand_id')
    _retype_role(OLD_ROLES, "CASE role::text WHEN 'super_admin' THEN 'admin' WHEN 'manager' THEN 'employee' ELSE role::text END")
