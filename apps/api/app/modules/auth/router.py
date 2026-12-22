from fastapi import APIRouter, Request, Response
from sqlalchemy import select

from app.common.responses import ApiResponse
from app.core.config import get_settings
from app.core.permissions import SESSION_COOKIE, CurrentUser, Db
from app.core.security import hash_token
from app.modules.auth import service
from app.modules.auth.models import AuthSession
from app.modules.auth.schemas import (
    ChangePasswordRequest,
    LoginRequest,
    ProfileUpdate,
    SessionOut,
    UserOut,
)

router = APIRouter(prefix="/auth", tags=["auth"])


@router.post("/login", response_model=ApiResponse[SessionOut])
def login(body: LoginRequest, request: Request, response: Response, db: Db):
    s = get_settings()
    ip = request.client.host if request.client else "unknown"
    token, session, user = service.login(db, body.email, body.password, ip)
    # Cross-origin SPA (separate Render static site) needs SameSite=None + Secure.
    response.set_cookie(
        SESSION_COOKIE,
        token,
        httponly=True,
        samesite="none" if s.cookie_secure else "lax",
        secure=s.cookie_secure,
        max_age=s.session_ttl_minutes * 60,
        path="/",
    )
    return ApiResponse(data=SessionOut(user=UserOut.model_validate(user), csrf_token=session.csrf_token))


@router.post("/logout", response_model=ApiResponse[None])
def logout(request: Request, response: Response, db: Db):
    # Unauthenticated logout is harmless: it only deletes the caller's own session.
    service.logout(db, request.cookies.get(SESSION_COOKIE))
    response.delete_cookie(SESSION_COOKIE, path="/")
    return ApiResponse(message="Logged out", data=None)


@router.get("/me", response_model=ApiResponse[SessionOut])
def me(request: Request, user: CurrentUser, db: Db):
    session = db.scalar(
        select(AuthSession).where(AuthSession.token_hash == hash_token(request.cookies[SESSION_COOKIE]))
    )
    return ApiResponse(data=SessionOut(user=UserOut.model_validate(user), csrf_token=session.csrf_token))


@router.patch("/me", response_model=ApiResponse[UserOut])
def update_me(body: ProfileUpdate, user: CurrentUser, db: Db):
    """Self-service: name only. Email and role are admin-managed."""
    return ApiResponse(message="Profile updated", data=service.update_profile(db, user, body.full_name))


@router.post("/change-password", response_model=ApiResponse[None])
def change_password(body: ChangePasswordRequest, request: Request, user: CurrentUser, db: Db):
    service.change_password(db, user, request.cookies[SESSION_COOKIE], body.current_password, body.new_password)
    return ApiResponse(message="Password changed. Other devices were signed out.", data=None)
