import uuid

from pydantic import BaseModel, EmailStr, Field, field_validator

from app.modules.auth.schemas import UserOut
from app.modules.users.models import Role, Store

__all__ = ["StatusUpdate", "UserCreate", "UserOut", "UserUpdate"]


def _name(v: str) -> str:
    v = " ".join(v.split())
    if not v:
        raise ValueError("must not be blank")
    return v


class UserCreate(BaseModel):
    """Which placement field is required depends on the role (checked in the service):
    admin -> brand_ids, sub_brand_admin -> brand_id, manager -> sub_brand_id."""

    full_name: str = Field(max_length=200)
    email: EmailStr
    password: str = Field(min_length=10, max_length=256)
    role: Role
    brand_ids: list[uuid.UUID] = Field(default_factory=list, max_length=100)
    brand_id: uuid.UUID | None = None
    sub_brand_id: uuid.UUID | None = None
    store: Store | None = None  # required for managers

    _n = field_validator("full_name")(_name)


class UserUpdate(BaseModel):
    # The role is deliberately not editable: changing tier means creating a new account.
    full_name: str | None = Field(default=None, max_length=200)
    email: EmailStr | None = None
    password: str | None = Field(default=None, min_length=10, max_length=256)
    brand_ids: list[uuid.UUID] | None = Field(default=None, max_length=100)
    brand_id: uuid.UUID | None = None
    sub_brand_id: uuid.UUID | None = None
    store: Store | None = None

    @field_validator("full_name")
    @classmethod
    def _n(cls, v: str | None) -> str | None:
        return _name(v) if v is not None else v


class StatusUpdate(BaseModel):
    is_active: bool
