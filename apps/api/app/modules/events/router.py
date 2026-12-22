import uuid

from fastapi import APIRouter

from app.common.responses import ApiResponse
from app.core.permissions import CurrentUser, Db, SubBrandAdminUser
from app.modules.events import service
from app.modules.events.schemas import EventCreate, EventDetail, EventOut, EventUpdate

router = APIRouter(prefix="/events", tags=["events"])


@router.get("", response_model=ApiResponse[list[EventOut]])
def list_events(user: CurrentUser, db: Db, sub_brand_id: uuid.UUID | None = None, is_active: bool | None = None):
    return ApiResponse(data=service.list_events(db, user, sub_brand_id=sub_brand_id, is_active=is_active))


@router.post("", response_model=ApiResponse[EventDetail], status_code=201)
def create_event(body: EventCreate, user: SubBrandAdminUser, db: Db):
    ev = service.create(db, user, body)
    return ApiResponse(message="Event created", data=service.detail(db, user, ev.id))


@router.get("/{event_id}", response_model=ApiResponse[EventDetail])
def get_event(event_id: uuid.UUID, user: CurrentUser, db: Db):
    return ApiResponse(data=service.detail(db, user, event_id))


@router.patch("/{event_id}", response_model=ApiResponse[EventDetail])
def update_event(event_id: uuid.UUID, body: EventUpdate, user: SubBrandAdminUser, db: Db):
    service.update(db, user, event_id, body)
    return ApiResponse(data=service.detail(db, user, event_id))
