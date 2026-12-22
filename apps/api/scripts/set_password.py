"""One-off: set a single user's password by email, via the users service (audited)."""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from sqlalchemy import select

from app.core.database import SessionLocal
from app.modules.users import service as users
from app.modules.users.models import User
from app.modules.users.schemas import UserUpdate

EMAIL = "mayank@screetract.com"
NEW_PASSWORD = "Admin@12345"

with SessionLocal() as db:
    user = db.scalar(select(User).where(User.email == EMAIL))
    if user is None:
        sys.exit(f"No user found with email {EMAIL}")
    users.update(db, user, user.id, UserUpdate(password=NEW_PASSWORD))
    print(f"Password updated for {EMAIL}")
