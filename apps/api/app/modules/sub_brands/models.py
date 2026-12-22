import uuid
from datetime import datetime

from sqlalchemy import Boolean, ForeignKey, Index, String, Text, Uuid, func, true
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.common.models import created_col, pk, updated_col
from app.core.database import Base
from app.modules.brands.models import Brand
from app.modules.users.models import User


class SubBrandLocation(Base):
    """A showroom the sub-brand trades from. Managers and check-ins refer to it by name (their `store`)."""

    __tablename__ = "sub_brand_locations"

    id: Mapped[uuid.UUID] = pk()
    sub_brand_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("sub_brands.id", ondelete="CASCADE")
    )
    name: Mapped[str] = mapped_column(String(80))
    address: Mapped[str | None] = mapped_column(String(300))
    is_active: Mapped[bool] = mapped_column(Boolean, server_default=true())
    created_at: Mapped[datetime] = created_col()


Index("uq_sub_brand_locations_name_lower", SubBrandLocation.sub_brand_id,
      func.lower(SubBrandLocation.name), unique=True)


class SubBrand(Base):
    __tablename__ = "sub_brands"

    id: Mapped[uuid.UUID] = pk()
    brand_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("brands.id", ondelete="RESTRICT"), index=True
    )
    name: Mapped[str] = mapped_column(String(120))
    description: Mapped[str | None] = mapped_column(Text)
    # Public https URL the browser loads the logo from; null = fall back to initials / the brand logo.
    logo_url: Mapped[str | None] = mapped_column(String(2048))
    logo_bg: Mapped[str | None] = mapped_column(String(7))
    assigned_user_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("users.id", ondelete="RESTRICT"), index=True
    )
    # Round-robin cursor: the manager who got the most recent check-in (see leads/assignment.py).
    last_assigned_user_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL")
    )
    is_active: Mapped[bool] = mapped_column(Boolean, server_default=true())
    created_at: Mapped[datetime] = created_col()
    updated_at: Mapped[datetime] = updated_col()

    brand: Mapped[Brand] = relationship(lazy="joined")
    assignee: Mapped[User] = relationship(foreign_keys=[assigned_user_id], lazy="joined")
    locations: Mapped[list[SubBrandLocation]] = relationship(
        lazy="selectin", order_by=(SubBrandLocation.created_at, SubBrandLocation.name),
        cascade="all, delete-orphan")

    def has_store(self, name: str) -> bool:
        """Whether visits can be booked at this location."""
        return any(x.name == name and x.is_active for x in self.locations)


# Sub-brand names are unique per parent brand, case-insensitively.
Index("uq_sub_brands_brand_name_lower", SubBrand.brand_id, func.lower(SubBrand.name), unique=True)
