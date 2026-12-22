import re
import uuid
from urllib.parse import urlsplit

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.modules.users.schemas import StatusUpdate

__all__ = ["BrandCreate", "BrandLimits", "BrandOut", "BrandPlan", "BrandUpdate", "StatusUpdate"]


def _clean(v: str) -> str:
    v = " ".join(v.split())
    if not v:
        raise ValueError("must not be blank")
    return v


def _logo(v: str | None) -> str | None:
    """A logo is fetched by visitors' browsers, so only a plain public https URL is accepted."""
    if v is None:
        return None
    v = v.strip()
    if not v:
        return None
    parts = urlsplit(v)
    if parts.scheme != "https" or not parts.hostname or parts.username or parts.password:
        raise ValueError("Enter a full https:// link to the logo image")
    return v


_HEX = re.compile(r"^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$")


def _color(v: str | None) -> str | None:
    """A logo backdrop is stored as lower-case #rrggbb; blank means "default"."""
    if v is None:
        return None
    v = v.strip()
    if not v:
        return None
    if not _HEX.match(v):
        raise ValueError("Enter a colour like #1f2937")
    v = v.lower()
    return "#" + "".join(c * 2 for c in v[1:]) if len(v) == 4 else v


class BrandCreate(BaseModel):
    name: str = Field(max_length=120)
    description: str | None = Field(default=None, max_length=2000)
    logo_url: str | None = Field(default=None, max_length=2048)
    logo_bg: str | None = Field(default=None, max_length=7)

    _n = field_validator("name")(_clean)
    _l = field_validator("logo_url")(_logo)
    _b = field_validator("logo_bg")(_color)


class BrandUpdate(BaseModel):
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


class BrandAdminOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    full_name: str
    is_active: bool


class BrandOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    name: str
    description: str | None
    logo_url: str | None = None
    logo_bg: str | None = None
    is_active: bool
    admins: list[BrandAdminOut]


class BrandLimits(BaseModel):
    sub_brands: int = Field(ge=1, le=1000)
    stores: int = Field(ge=1, le=1000)
    people_per_store: int = Field(ge=1, le=1000)


class StoreUsage(BaseModel):
    name: str
    people: int


class BrandPlan(BaseModel):
    limits: BrandLimits
    sub_brands_used: int
    stores: list[StoreUsage]
    sales_email: str | None
