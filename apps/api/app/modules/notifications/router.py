from fastapi import APIRouter, Request

from app.common.responses import ApiResponse
from app.core.config import get_settings
from app.core.permissions import CurrentUser, Db
from app.modules.notifications import service
from app.modules.notifications.schemas import (
    MarkRead,
    NotificationList,
    NotificationOut,
    PushConfig,
    PushSubscribe,
    PushUnsubscribe,
)

router = APIRouter(prefix="/notifications", tags=["notifications"])


@router.get("", response_model=ApiResponse[NotificationList])
def list_notifications(user: CurrentUser, db: Db):
    items, unread = service.list_for(db, user)
    return ApiResponse(data=NotificationList(items=[NotificationOut.model_validate(n) for n in items], unread=unread))


@router.post("/read", response_model=ApiResponse[None])
def mark_read(body: MarkRead, user: CurrentUser, db: Db):
    service.mark_read(db, user, body.ids, body.all)
    return ApiResponse(data=None)


@router.get("/push/config", response_model=ApiResponse[PushConfig])
def push_config(_: CurrentUser):
    s = get_settings()
    return ApiResponse(data=PushConfig(enabled=service.push_enabled(), public_key=s.vapid_public_key if service.push_enabled() else None))


@router.post("/push/subscribe", response_model=ApiResponse[None])
def subscribe(body: PushSubscribe, request: Request, user: CurrentUser, db: Db):
    service.subscribe(db, user, body, request.headers.get("user-agent"))
    return ApiResponse(message="Notifications enabled on this device", data=None)


@router.post("/push/unsubscribe", response_model=ApiResponse[None])
def unsubscribe(body: PushUnsubscribe, user: CurrentUser, db: Db):
    service.unsubscribe(db, user, body.endpoint)
    return ApiResponse(data=None)
