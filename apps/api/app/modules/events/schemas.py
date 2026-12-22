import uuid
from datetime import date, datetime
from decimal import Decimal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator


class _Fields(BaseModel):
    model_config = ConfigDict(extra="forbid")

    @field_validator("name", "venue", check_fields=False)
    @classmethod
    def _tidy(cls, v: str | None) -> str | None:
        return " ".join(v.split()) or None if v is not None else None

    @model_validator(mode="after")
    def _dates(self):
        s, e = getattr(self, "starts_on", None), getattr(self, "ends_on", None)
        if s and e and e < s:
            raise ValueError("The end date cannot be before the start date")
        return self


class EventCreate(_Fields):
    sub_brand_id: uuid.UUID
    name: str = Field(min_length=2, max_length=120)
    venue: str | None = Field(None, max_length=200)
    starts_on: date | None = None
    ends_on: date | None = None


class EventUpdate(_Fields):
    name: str | None = Field(None, min_length=2, max_length=120)
    venue: str | None = Field(None, max_length=200)
    starts_on: date | None = None
    ends_on: date | None = None
    is_active: bool | None = None

    @model_validator(mode="after")
    def _not_cleared(self):
        for f in ("name", "is_active"):
            if f in self.model_fields_set and getattr(self, f) is None:
                raise ValueError(f"{f} cannot be empty")
        return self


class Ref(BaseModel):
    id: uuid.UUID
    name: str


class EventOut(BaseModel):
    id: uuid.UUID
    name: str
    venue: str | None
    starts_on: date | None
    ends_on: date | None
    is_active: bool
    brand: Ref
    sub_brand: Ref
    # Counts only include the leads the caller may see (a manager sees their own).
    lead_count: int
    won_count: int
    created_at: datetime


class Bucket(BaseModel):
    key: str
    name: str
    count: int


class DayCount(BaseModel):
    date: date
    count: int


class EventDetail(EventOut):
    by_status: list[Bucket]
    by_source: list[Bucket]
    by_manager: list[Bucket]
    daily: list[DayCount]
    # One sub-brand, so these can be added up (unlike values across sub-brands).
    quotation_total: Decimal
    order_total: Decimal
