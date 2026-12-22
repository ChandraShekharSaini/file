import secrets
from datetime import UTC, datetime
from typing import Annotated

from fastapi import Depends, Request
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.exceptions import AuthenticationError, PermissionDeniedError
from app.core.security import hash_token
from app.modules.auth.models import AuthSession
from app.modules.users.models import Role, User

SESSION_COOKIE = "session"
SAFE_METHODS = {"GET", "HEAD", "OPTIONS"}

Db = Annotated[Session, Depends(get_db)]


def get_current_user(request: Request, db: Db) -> User:
    token = request.cookies.get(SESSION_COOKIE)
    if not token:
        raise AuthenticationError("Not authenticated")
    row = db.execute(
        select(AuthSession, User)
        .join(User, User.id == AuthSession.user_id)
        .where(AuthSession.token_hash == hash_token(token))
    ).first()
    if row is None or row.AuthSession.expires_at <= datetime.now(UTC) or not row.User.is_active:
        raise AuthenticationError("Session expired or invalid")
    if request.method not in SAFE_METHODS:
        sent = request.headers.get("X-CSRF-Token", "")
        if not secrets.compare_digest(sent, row.AuthSession.csrf_token):
            raise PermissionDeniedError("Invalid CSRF token")
    return row.User


CurrentUser = Annotated[User, Depends(get_current_user)]


def require_at_least(role: Role):
    """Role gate on the hierarchy. It only checks *tier*; row-level scope is enforced in the
    services via app.core.access, so passing this gate never implies access to a given row."""

    def checker(user: CurrentUser) -> User:
        if not user.role.rank >= role.rank:
            raise PermissionDeniedError("You do not have permission to perform this action")
        return user

    return checker


SuperAdminUser = Annotated[User, Depends(require_at_least(Role.super_admin))]
AdminUser = Annotated[User, Depends(require_at_least(Role.admin))]  # admin or above
SubBrandAdminUser = Annotated[User, Depends(require_at_least(Role.sub_brand_admin))]  # sub brand admin or above
