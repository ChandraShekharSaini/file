import uuid

from pydantic import BaseModel, Field, field_validator

from app.modules.brands.schemas import _clean, _color, _logo
from app.modules.users.schemas import StatusUpdate

__all__ = ["AssigneePreview", "AssignmentUpdate", "StatusUpdate", "SubBrandCreate", "SubBrandOut", "SubBrandUpdate"]


class LocationIn(BaseModel):
    name: str = Field(max_length=80)
    address: str | None = Field(default=None, max_length=300)

    _n = field_validator("name")(_clean)


class LocationUpdate(BaseModel):
    name: str | None = Field(default=None, max_length=80)
    address: str | None = Field(default=None, max_length=300)
    is_active: bool | None = None

    @field_validator("name")
    @classmethod
    def _n(cls, v: str | None) -> str | None:
        return _clean(v) if v is not None else v


class LocationOut(BaseModel):
    id: uuid.UUID
    name: str
    address: str | None
    is_active: bool


class PublicLocation(BaseModel):
    name: str
    address: str | None


class SubBrandCreate(BaseModel):
    brand_id: uuid.UUID
    name: str = Field(max_length=120)
    description: str | None = Field(default=None, max_length=2000)
    logo_url: str | None = Field(default=None, max_length=2048)
    logo_bg: str | None = Field(default=None, max_length=7)
    assigned_user_id: uuid.UUID
    location: LocationIn  # the first store; more can be added later

    _n = field_validator("name")(_clean)
    _l = field_validator("logo_url")(_logo)
    _b = field_validator("logo_bg")(_color)


class SubBrandUpdate(BaseModel):
    name: str | None = Field(default=None, max_length=120)
    description: str | None = Field(default=None, max_length=2000)
    logo_url: str | None = Field(default=None, max_length=2048)
    logo_bg: str | None = Field(default=None, max_length=7)

    _l = field_validator("logo_url")(_logo)
    _b = field_validator("logo_bg")(_color)

    @field_validator("name")
    @classmethod
    def _n(cls, v: str | None) -> str | None:
        return _clean(v) if v is not None else v


class AssignmentUpdate(BaseModel):
    assigned_user_id: uuid.UUID


class _Ref(BaseModel):
    id: uuid.UUID
    name: str


class ManagerRef(BaseModel):
    id: uuid.UUID
    full_name: str


class _Manager(BaseModel):
    id: uuid.UUID
    full_name: str
    is_active: bool


class SubBrandOut(BaseModel):
    id: uuid.UUID
    name: str
    description: str | None
    logo_url: str | None = None
    logo_bg: str | None = None
    is_active: bool
    brand: _Ref
    brand_is_active: bool
    assignee: _Manager
    lead_count: int
    locations: list[LocationOut]
    usable: bool  # active sub-brand + active brand + active assignee


class PublicSubBrand(BaseModel):
    """Deliberately minimal: no check-in counts, emails or status flags."""

    id: uuid.UUID
    name: str
    logo_url: str | None = None
    logo_bg: str | None = None
    brand: _Ref
    locations: list[PublicLocation]  # active ones only


class AssigneePreview(BaseModel):
    sub_brand: _Ref
    brand: _Ref
    assigned_manager: ManagerRef
