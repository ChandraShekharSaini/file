import uuid
from datetime import datetime
from decimal import Decimal

from sqlalchemy import ForeignKey, Index, Integer, LargeBinary, Numeric, String, Text, Uuid
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.common.models import created_col, pk
from app.core.database import Base
from app.modules.brands.models import Brand
from app.modules.events.models import Event
from app.modules.sub_brands.models import SubBrand
from app.modules.users.models import User


def _fk(table: str) -> Mapped[uuid.UUID]:
    return mapped_column(Uuid(as_uuid=True), ForeignKey(f"{table}.id", ondelete="RESTRICT"))


class LeadPhoto(Base):
    """Visitor photo, uploaded before the check-in is submitted and attached to the lead by id."""

    __tablename__ = "lead_photos"

    id: Mapped[uuid.UUID] = pk()
    content_type: Mapped[str] = mapped_column(String(32))
    data: Mapped[bytes] = mapped_column(LargeBinary)
    created_at: Mapped[datetime] = created_col()


class Lead(Base):
    """One enquiry. Brand and sub-brand are fixed at creation; the assignee changes only through an
    explicit reassignment, never because a sub-brand or user was edited."""

    __tablename__ = "leads"
    __table_args__ = (
        Index("ix_leads_created_at", "created_at"),
        Index("ix_leads_sub_brand_id", "sub_brand_id"),
        Index("ix_leads_brand_id", "brand_id"),
        Index("ix_leads_assigned_user_id", "assigned_user_id"),
        Index("ix_leads_created_by", "created_by"),
        Index("ix_leads_email", "email"),
        Index("ix_leads_phone", "phone"),
        # "same visitor at the same sub-brand" lookups (duplicate guard, repeat visits)
        Index("ix_leads_sub_brand_phone", "sub_brand_id", "phone"),
        Index("ix_leads_sub_brand_email", "sub_brand_id", "email"),
        Index("ix_leads_event_id", "event_id"),
    )

    id: Mapped[uuid.UUID] = pk()
    full_name: Mapped[str] = mapped_column(String(200))
    # NULL when not given. Never "": matching on email must not pair up two customers who both left it blank.
    email: Mapped[str | None] = mapped_column(String(320))
    phone: Mapped[str] = mapped_column(String(32))
    reason: Mapped[str] = mapped_column(String(500), server_default="")
    photo_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("lead_photos.id", ondelete="RESTRICT"))
    channel: Mapped[str] = mapped_column(String(16), server_default="walk_in")  # walk_in | phone | import
    store: Mapped[str | None] = mapped_column(String(80))  # which showroom the visit or enquiry is for
    location: Mapped[str | None] = mapped_column(String(200))  # the customer's own area
    lead_source: Mapped[str | None] = mapped_column(String(40))
    customer_type: Mapped[str | None] = mapped_column(String(16))
    project_stage: Mapped[str | None] = mapped_column(String(40))
    product_category: Mapped[str | None] = mapped_column(String(40))
    # NULL only on leads that predate status tracking.
    status: Mapped[str | None] = mapped_column(String(16), server_default="new")
    assignment_method: Mapped[str | None] = mapped_column(String(24))
    # Per lead, so per sub-brand. Never summed across sub-brands.
    quotation_value: Mapped[Decimal | None] = mapped_column(Numeric(12, 2))
    order_value: Mapped[Decimal | None] = mapped_column(Numeric(12, 2))
    drawing_link: Mapped[str | None] = mapped_column(String(2048))
    # Customer requirements, preferred site visit dates, special instructions. Visible to whoever can see the lead.
    notes: Mapped[str | None] = mapped_column(Text)
    event_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("events.id", ondelete="RESTRICT"))
    # The team member who most recently attended the customer (see LeadVisit for the full history).
    attended_by_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("users.id", ondelete="RESTRICT"))
    brand_id: Mapped[uuid.UUID] = _fk("brands")
    sub_brand_id: Mapped[uuid.UUID] = _fk("sub_brands")
    assigned_user_id: Mapped[uuid.UUID] = _fk("users")
    # NULL = submitted through the public form (no login).
    created_by: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("users.id", ondelete="RESTRICT"))
    created_at: Mapped[datetime] = created_col()

    brand: Mapped[Brand] = relationship(lazy="joined")
    sub_brand: Mapped[SubBrand] = relationship(lazy="joined")
    assignee: Mapped[User] = relationship(foreign_keys=[assigned_user_id], lazy="joined")
    creator: Mapped[User | None] = relationship(foreign_keys=[created_by], lazy="joined")
    attendant: Mapped[User | None] = relationship(foreign_keys=[attended_by_id], lazy="joined")
    event: Mapped[Event | None] = relationship(lazy="joined")
    phones: Mapped[list["LeadPhone"]] = relationship(
        lazy="selectin", order_by="LeadPhone.position", cascade="all, delete-orphan")

    @property
    def extra_phones(self) -> list[str]:
        return [p.phone for p in self.phones]


class LeadPhone(Base):
    """Further contact numbers for the same customer. The first number stays on Lead.phone, which is what
    assignment, repeat-visit and duplicate matching use."""

    __tablename__ = "lead_phones"
    __table_args__ = (
        Index("ix_lead_phones_lead_id", "lead_id"),
        Index("ix_lead_phones_phone", "phone"),
        Index("uq_lead_phones_lead_phone", "lead_id", "phone", unique=True),
    )

    id: Mapped[uuid.UUID] = pk()
    lead_id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), ForeignKey("leads.id", ondelete="CASCADE"))
    phone: Mapped[str] = mapped_column(String(32))
    position: Mapped[int] = mapped_column(Integer)


class LeadVisit(Base):
    """One occasion a team member attended the customer. Append-only."""

    __tablename__ = "lead_visits"
    __table_args__ = (Index("ix_lead_visits_lead_id_visited_at", "lead_id", "visited_at"),)

    id: Mapped[uuid.UUID] = pk()
    lead_id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), ForeignKey("leads.id", ondelete="CASCADE"))
    attended_by_id: Mapped[uuid.UUID] = _fk("users")
    recorded_by_id: Mapped[uuid.UUID] = _fk("users")
    note: Mapped[str | None] = mapped_column(String(500))
    visited_at: Mapped[datetime] = created_col()

    attended_by: Mapped[User] = relationship(foreign_keys=[attended_by_id], lazy="joined")
    recorded_by: Mapped[User] = relationship(foreign_keys=[recorded_by_id], lazy="joined")


class LeadFile(Base):
    """A project drawing. Bytes live in the database, so uploads are capped; big files use drawing_link."""

    __tablename__ = "lead_files"
    __table_args__ = (Index("ix_lead_files_lead_id", "lead_id"),)

    id: Mapped[uuid.UUID] = pk()
    lead_id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), ForeignKey("leads.id", ondelete="CASCADE"))
    filename: Mapped[str] = mapped_column(String(200))
    content_type: Mapped[str] = mapped_column(String(64))
    size: Mapped[int] = mapped_column(Integer)
    data: Mapped[bytes] = mapped_column(LargeBinary, deferred=True)
    uploaded_by: Mapped[uuid.UUID] = _fk("users")
    created_at: Mapped[datetime] = created_col()


class IdempotencyKey(Base):
    """Scope: the key alone (clients send random UUIDs). Purged after idempotency_retention_hours."""

    __tablename__ = "idempotency_keys"

    id: Mapped[uuid.UUID] = pk()
    key: Mapped[str] = mapped_column(String(128))
    request_hash: Mapped[str] = mapped_column(String(64))
    lead_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("leads.id", ondelete="CASCADE")
    )
    created_at: Mapped[datetime] = created_col()

    __table_args__ = (
        Index("uq_idempotency_key", "key", unique=True),
        Index("ix_idempotency_created_at", "created_at"),
    )
