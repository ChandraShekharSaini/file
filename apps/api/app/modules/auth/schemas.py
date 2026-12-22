import uuid

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator

from app.modules.users.models import Role


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=256)


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    full_name: str
    email: str
    role: Role
    is_active: bool
    # Placement in the hierarchy: brand_ids for admins, brand_id for sub brand admins and
    # managers, sub_brand_id for managers.
    brand_ids: list[uuid.UUID] = []
    brand_id: uuid.UUID | None = None
    sub_brand_id: uuid.UUID | None = None
    store: str | None = None


class SessionOut(BaseModel):
    user: UserOut
    csrf_token: str


class ChangePasswordRequest(BaseModel):
    current_password: str = Field(min_length=1, max_length=256)
    new_password: str = Field(min_length=10, max_length=256)


class ProfileUpdate(BaseModel):
    full_name: str = Field(max_length=200)

    @field_validator("full_name")
    @classmethod
    def _name(cls, v: str) -> str:
        v = " ".join(v.split())
        if len(v) < 2:
            raise ValueError("must be at least 2 characters")
        return v
