import uuid
from datetime import datetime
from decimal import Decimal
from typing import Literal
from urllib.parse import urlsplit

import phonenumbers
from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator, model_validator

from app.core.config import get_settings
from app.modules.users.models import Store

# Mirrored in apps/web/src/lib/lead-options.ts
LeadSource = Literal["Referral", "Website", "Social media", "Advertisement", "Architect/Designer", "Other"]
ProjectStage = Literal["Planning", "Construction", "Renovation", "Ready to install"]
ProductCategory = Literal["Windows", "Doors", "Security doors", "Other"]
CustomerType = Literal["new", "existing"]
Channel = Literal["walk_in", "phone", "import"]
Status = Literal["new", "in_progress", "won", "lost"]


def normalise_phone(v: str) -> str:
    """To E.164, or ValueError. Shared by single check-ins, extra numbers and the file import."""
    try:
        num = phonenumbers.parse(v.strip(), get_settings().default_phone_region)
    except phonenumbers.NumberParseException:
        raise ValueError("is not a valid phone number") from None
    if not phonenumbers.is_valid_number(num):
        raise ValueError("is not a valid phone number")
    return phonenumbers.format_number(num, phonenumbers.PhoneNumberFormat.E164)


MAX_EXTRA_PHONES = 4


class _Normalised(BaseModel):
    # Anything unknown (brand_id, ...) is rejected, never trusted.
    model_config = ConfigDict(extra="forbid")

    @field_validator("reason", check_fields=False)
    @classmethod
    def _reason(cls, v: str) -> str:
        v = " ".join(v.split())
        if len(v) < 3:
            raise ValueError("must be at least 3 characters")
        return v

    @field_validator("full_name", check_fields=False)
    @classmethod
    def _name(cls, v: str) -> str:
        v = " ".join(v.split())
        if len(v) < 2:
            raise ValueError("must be at least 2 characters")
        return v

    @field_validator("email", mode="before", check_fields=False)
    @classmethod
    def _email_blank(cls, v):
        # Optional: a blank box means "not given", stored as NULL (see Lead.email).
        return None if v is None or (isinstance(v, str) and not v.strip()) else v

    @field_validator("email", check_fields=False)
    @classmethod
    def _email(cls, v: str | None) -> str | None:
        return v.strip().lower() if v else None

    @field_validator("phone", check_fields=False)
    @classmethod
    def _phone(cls, v: str) -> str:
        return normalise_phone(v)

    @field_validator("extra_phones", check_fields=False)
    @classmethod
    def _extra_phones(cls, v: list[str] | None) -> list[str] | None:
        if v is None:
            return None
        # Blank boxes are ignored; repeats collapse to one. The primary number is dropped in the service.
        return list(dict.fromkeys(normalise_phone(x) for x in v if x.strip()))

    @field_validator("notes", check_fields=False)
    @classmethod
    def _notes(cls, v: str | None) -> str | None:
        return (v or "").strip() or None

    @field_validator("location", check_fields=False)
    @classmethod
    def _location(cls, v: str | None) -> str | None:
        return " ".join(v.split()) or None if v is not None else None

    @field_validator("drawing_link", check_fields=False)
    @classmethod
    def _link(cls, v: str | None) -> str | None:
        v = (v or "").strip()
        if not v:
            return None
        p = urlsplit(v)
        if p.scheme != "https" or not p.hostname or p.username or any(c.isspace() for c in v):
            raise ValueError("must be an https:// link")
        return v


class _Details(_Normalised):
    store: Store | None = None
    location: str | None = Field(None, max_length=200)
    lead_source: LeadSource | None = None
    customer_type: CustomerType | None = None
    project_stage: ProjectStage | None = None
    product_category: ProductCategory | None = None
    drawing_link: str | None = Field(None, max_length=2048)
    notes: str | None = Field(None, max_length=2000)
    # Must be an open event of the chosen sub-brand (checked in the service).
    event_id: uuid.UUID | None = None


class LeadCreate(_Details):
    """The public form. The new details are optional here so already-installed copies of the web app keep working."""

    full_name: str = Field(max_length=200)
    email: EmailStr | None = None
    phone: str = Field(max_length=32)
    extra_phones: list[str] = Field(default_factory=list, max_length=MAX_EXTRA_PHONES)
    sub_brand_id: uuid.UUID
    reason: str = Field(max_length=500)


class StaffLeadCreate(LeadCreate):
    channel: Channel = "walk_in"
    assigned_user_id: uuid.UUID | None = None  # None = assign automatically
    attended_by_id: uuid.UUID | None = None  # who is dealing with the customer now; recorded as a visit
    store: Store
    location: str = Field(max_length=200)
    lead_source: LeadSource
    customer_type: CustomerType

    @model_validator(mode="after")
    def _location_given(self):
        if not self.location:
            raise ValueError("location is required")
        return self


class ImportLeadCreate(LeadCreate):
    """One row of an uploaded file. Built by the importer, never accepted from a request body."""

    channel: Channel = "import"


class LeadUpdate(_Details):
    full_name: str | None = Field(None, max_length=200)
    email: EmailStr | None = None
    phone: str | None = Field(None, max_length=32)
    extra_phones: list[str] | None = Field(None, max_length=MAX_EXTRA_PHONES)
    reason: str | None = Field(None, max_length=500)
    status: Status | None = None
    quotation_value: Decimal | None = Field(None, ge=0, max_digits=12, decimal_places=2)
    order_value: Decimal | None = Field(None, ge=0, max_digits=12, decimal_places=2)

    @model_validator(mode="after")
    def _not_cleared(self):
        for f in ("full_name", "phone", "extra_phones", "reason", "status", "store"):
            if f in self.model_fields_set and getattr(self, f) is None:
                raise ValueError(f"{f} cannot be empty")
        return self


class Reassign(BaseModel):
    model_config = ConfigDict(extra="forbid")

    assigned_user_id: uuid.UUID


class PreviewRequest(_Normalised):
    sub_brand_id: uuid.UUID
    phone: str = Field(max_length=32)
    email: str | None = Field(None, max_length=320)
    store: Store | None = None


class Ref(BaseModel):
    id: uuid.UUID
    name: str


class PersonRef(BaseModel):
    id: uuid.UUID
    full_name: str


class CreatedLeadOut(BaseModel):
    """What a create call returns. Deliberately slim: the public form can be answered with an earlier
    check-in (duplicate guard), which must not expose contact details, status or values."""

    id: uuid.UUID
    full_name: str
    reason: str
    has_photo: bool
    brand: Ref
    sub_brand: Ref
    store: str | None
    assigned_manager: PersonRef
    repeat_count: int = 0
    # True when this request was the same visit submitted twice, so no new check-in was made.
    already_checked_in: bool = False
    can_open: bool = False  # the caller may open this lead (staff only)


class EventRef(BaseModel):
    id: uuid.UUID
    name: str


class LeadOut(BaseModel):
    id: uuid.UUID
    full_name: str
    email: str | None
    phone: str
    extra_phones: list[str] = []
    reason: str
    has_photo: bool
    brand: Ref
    sub_brand: Ref
    assigned_manager: PersonRef
    registered_by: PersonRef | None  # None = public form
    created_at: datetime
    channel: str
    store: str | None
    location: str | None
    lead_source: str | None
    customer_type: str | None
    project_stage: str | None
    product_category: str | None
    status: str | None
    assignment_method: str | None
    quotation_value: Decimal | None
    order_value: Decimal | None
    drawing_link: str | None
    notes: str | None = None
    event: EventRef | None = None
    attended_by: PersonRef | None = None
    # Earlier visits by the same person (same phone or email) at the same sub-brand.
    repeat_count: int = 0
    last_visit_at: datetime | None = None


class StorePersonRef(PersonRef):
    store: str | None


class AssignmentPreview(BaseModel):
    suggested: StorePersonRef | None
    method: str
    previous: StorePersonRef | None
    previous_unavailable: bool
    existing_customer: bool


class ManagerOption(BaseModel):
    id: uuid.UUID
    full_name: str
    store: str | None
    active_leads: int


class FileOut(BaseModel):
    id: uuid.UUID
    filename: str
    content_type: str
    size: int
    created_at: datetime


class VisitCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    attended_by_id: uuid.UUID | None = None  # None = the person recording it, if they work this sub-brand
    note: str | None = Field(None, max_length=500)

    @field_validator("note")
    @classmethod
    def _note(cls, v: str | None) -> str | None:
        return " ".join((v or "").split()) or None


class VisitOut(BaseModel):
    id: uuid.UUID
    attended_by: PersonRef
    recorded_by: PersonRef
    note: str | None
    visited_at: datetime


class ImportRow(BaseModel):
    row: int  # the row number as it appears in the spreadsheet
    name: str
    outcome: Literal["created", "skipped", "error"]
    message: str | None = None


class ImportResult(BaseModel):
    dry_run: bool
    total: int
    created: int  # on a dry run: how many would be
    skipped: int
    failed: int
    # Only rows that need attention, capped; the counts above cover everything.
    problems: list[ImportRow]
