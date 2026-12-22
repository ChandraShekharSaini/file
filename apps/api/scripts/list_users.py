"""Read-only: print all users' email/role/name. Never selects password_hash."""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from sqlalchemy import select

from app.core.database import SessionLocal
from app.modules.brands.models import Brand  # noqa: F401 (registers relationship target)
from app.modules.sub_brands.models import SubBrand  # noqa: F401 (registers relationship target)
from app.modules.users.models import User

with SessionLocal() as db:
    rows = db.scalars(select(User).order_by(User.role, User.email)).all()
    print(f'{"EMAIL":<45} {"ROLE":<13} {"NAME"}')
    print("-" * 90)
    for u in rows:
        print(f"{u.email:<45} {u.role.value:<13} {u.full_name}")
    print(f"\ntotal: {len(rows)}", file=sys.stderr)
