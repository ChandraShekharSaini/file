import uuid
from datetime import date, datetime

from sqlalchemy import Boolean, Date, ForeignKey, Index, String, Uuid, func, true
from sqlalchemy.orm import Mapped, mapped_column

from app.common.models import created_col, pk, updated_col
from app.core.database import Base


class Event(Base):
    """An exhibition, campaign or other occasion that brings in leads. Belongs to one sub-brand, so its
    numbers (including order values) never mix sub-brands. Events are closed, not deleted, so leads keep
    their history."""

    __tablename__ = "events"

    id: Mapped[uuid.UUID] = pk()
    brand_id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), ForeignKey("brands.id", ondelete="RESTRICT"))
    sub_brand_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("sub_brands.id", ondelete="RESTRICT"))
    name: Mapped[str] = mapped_column(String(120))
    venue: Mapped[str | None] = mapped_column(String(200))
    starts_on: Mapped[date | None] = mapped_column(Date)
    ends_on: Mapped[date | None] = mapped_column(Date)
    is_active: Mapped[bool] = mapped_column(Boolean, server_default=true())
    created_by: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), ForeignKey("users.id", ondelete="RESTRICT"))
    created_at: Mapped[datetime] = created_col()
    updated_at: Mapped[datetime] = updated_col()


Index("ix_events_sub_brand_id", Event.sub_brand_id)
Index("ix_events_brand_id", Event.brand_id)
Index("uq_events_sub_brand_name_lower", Event.sub_brand_id, func.lower(Event.name), unique=True)
