import uuid

from fastapi import APIRouter

from app.common.responses import ApiResponse
from app.core.permissions import Db, SubBrandAdminUser
from app.modules.users import service
from app.modules.users.models import Role
from app.modules.users.schemas import StatusUpdate, UserCreate, UserOut, UserUpdate

router = APIRouter(prefix="/users", tags=["users"])

# Every route needs manager or above; which rows a caller can see or touch is decided in the
# service from the role hierarchy (strictly lower tiers inside their own brands/sub-brands).


@router.get("", response_model=ApiResponse[list[UserOut]])
def list_users(actor: SubBrandAdminUser, db: Db, role: Role | None = None, is_active: bool | None = None,
               brand_id: uuid.UUID | None = None, sub_brand_id: uuid.UUID | None = None):
    return ApiResponse(data=service.list_users(db, actor, role, is_active, brand_id, sub_brand_id))


@router.post("", response_model=ApiResponse[UserOut], status_code=201)
def create_user(body: UserCreate, actor: SubBrandAdminUser, db: Db):
    return ApiResponse(message="User created", data=service.create(db, actor, body))


@router.get("/{user_id}", response_model=ApiResponse[UserOut])
def get_user(user_id: uuid.UUID, actor: SubBrandAdminUser, db: Db):
    return ApiResponse(data=service.get(db, actor, user_id))


@router.patch("/{user_id}", response_model=ApiResponse[UserOut])
def update_user(user_id: uuid.UUID, body: UserUpdate, actor: SubBrandAdminUser, db: Db):
    return ApiResponse(message="User updated", data=service.update(db, actor, user_id, body))


@router.patch("/{user_id}/status", response_model=ApiResponse[UserOut])
def set_user_status(user_id: uuid.UUID, body: StatusUpdate, actor: SubBrandAdminUser, db: Db):
    return ApiResponse(data=service.set_status(db, actor, user_id, body.is_active))
