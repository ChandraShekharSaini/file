import time
from collections import defaultdict, deque
from datetime import UTC, datetime, timedelta

from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.exceptions import AppError, AuthenticationError, BusinessRuleError
from app.core.security import hash_password, hash_token, new_token, verify_password
from app.modules.audit import service as audit
from app.modules.auth.models import AuthSession
from app.modules.users.models import User

_attempts: dict[str, deque[float]] = defaultdict(deque)


class RateLimitedError(AppError):
    status_code, code = 429, "rate_limited"


def _check_rate_limit(key: str) -> None:
    s = get_settings()
    now = time.monotonic()
    q = _attempts[key]
    while q and now - q[0] > s.login_rate_limit_window_seconds:
        q.popleft()
    if len(q) >= s.login_rate_limit_attempts:
        raise RateLimitedError("Too many login attempts. Try again later.")


def login(db: Session, email: str, password: str, client_ip: str) -> tuple[str, AuthSession, User]:
    email = email.strip().lower()
    key = f"{client_ip}|{email}"
    _check_rate_limit(key)
    user = db.scalar(select(User).where(User.email == email))
    ok = verify_password(user.password_hash if user else None, password)
    if not ok or user is None or not user.is_active:
        _attempts[key].append(time.monotonic())
        raise AuthenticationError("Invalid email or password")
    _attempts.pop(key, None)

    token = new_token()
    session = AuthSession(
        token_hash=hash_token(token),
        csrf_token=new_token(),
        user_id=user.id,
        expires_at=datetime.now(UTC) + timedelta(minutes=get_settings().session_ttl_minutes),
    )
    db.add(session)
    db.execute(delete(AuthSession).where(AuthSession.expires_at <= datetime.now(UTC)))
    audit.record(db, user.id, "user.login", "user", user.id)
    db.commit()
    return token, session, user


def logout(db: Session, token: str | None) -> None:
    if token:
        db.execute(delete(AuthSession).where(AuthSession.token_hash == hash_token(token)))
        db.commit()


def change_password(db: Session, user: User, token: str, current: str, new: str) -> None:
    key = f"pw|{user.id}"
    _check_rate_limit(key)  # a stolen session shouldn't be able to brute-force the current password
    if not verify_password(user.password_hash, current):
        _attempts[key].append(time.monotonic())
        raise BusinessRuleError("Current password is incorrect")
    if current == new:
        raise BusinessRuleError("Choose a password different from your current one")
    user.password_hash = hash_password(new)
    # Sign out every other device; keep the one making the change.
    db.execute(delete(AuthSession).where(
        AuthSession.user_id == user.id, AuthSession.token_hash != hash_token(token)))
    audit.record(db, user.id, "user.password_change", "user", user.id)
    db.commit()
    _attempts.pop(key, None)


def update_profile(db: Session, user: User, full_name: str) -> User:
    user.full_name = full_name
    audit.record(db, user.id, "user.update", "user", user.id, fields=["full_name"])
    db.commit()
    return user
