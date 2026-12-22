"""remove the receptionist role; existing receptionists become managers

Revision ID: 0012
Revises: 0011

One way per account: after the upgrade nobody can tell which managers used to be receptionists,
so back up the database first. Receptionists without a sub-brand become unplaced managers.
"""
from collections.abc import Sequence

from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = '0012'
down_revision: str | Sequence[str] | None = '0011'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

ROLES = ('super_admin', 'admin', 'sub_brand_admin', 'manager')


def _retype_role(to: tuple[str, ...], mapping: str) -> None:
    op.execute("ALTER TYPE user_role RENAME TO user_role_old")
    postgresql.ENUM(*to, name='user_role').create(op.get_bind())
    op.execute(f"ALTER TABLE users ALTER COLUMN role TYPE user_role USING ({mapping})::user_role")
    op.execute("DROP TYPE user_role_old")


def upgrade() -> None:
    _retype_role(ROLES, "CASE role::text WHEN 'receptionist' THEN 'manager' ELSE role::text END")


def downgrade() -> None:
    # Restores the enum value only; converted accounts stay managers.
    _retype_role((*ROLES, 'receptionist'), "role::text")
