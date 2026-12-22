import enum
import uuid
from datetime import datetime
from typing import Annotated

from pydantic import StringConstraints
from sqlalchemy import Boolean, Column, Enum, ForeignKey, String, Table, Uuid, true
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.common.models import created_col, pk, updated_col
from app.core.database import Base

# The showrooms. Every sub-brand operates in each. Mirrored in apps/web/src/lib/lead-options.ts
# The name of one of a sub-brand's store locations (see sub_brands/models.py).
Store = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=80)]


class Role(str, enum.Enum):
    """Strict hierarchy, highest first: super_admin > admin > sub_brand_admin > manager."""

    super_admin = "super_admin"  # whole platform
    admin = "admin"  # one or more brands
    sub_brand_admin = "sub_brand_admin"  # owns one or more sub-brands of a single brand
    manager = "manager"  # sales manager of a single sub-brand; leads are assigned to them

    @property
    def rank(self) -> int:
        return _RANK[self]

    def outranks(self, other: "Role") -> bool:
        return self.rank > other.rank


_RANK = {
    Role.manager: 2, Role.sub_brand_admin: 3, Role.admin: 4, Role.super_admin: 5,
}

# Which brands an admin runs (many-to-many: a brand may have several admins).
brand_admins = Table(
    "brand_admins",
    Base.metadata,
    Column("brand_id", Uuid(as_uuid=True), ForeignKey("brands.id", ondelete="CASCADE"), primary_key=True),
    Column("user_id", Uuid(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), primary_key=True, index=True),
)


class User(Base):
    __tablename__ = "users"

    id: Mapped[uuid.UUID] = pk()
    full_name: Mapped[str] = mapped_column(String(200))
    # Stored lower-cased by the service layer; unique constraint enforces it.
    email: Mapped[str] = mapped_column(String(320), unique=True)
    password_hash: Mapped[str] = mapped_column(String(255))
    role: Mapped[Role] = mapped_column(Enum(Role, name="user_role"))
    # Tenancy: sub brand admins and managers belong to exactly one brand; admins to many
    # (brand_admins); super admins to none.
    brand_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("brands.id", ondelete="RESTRICT"), index=True)
    # Managers: the one sub-brand whose check-ins they handle.
    sub_brand_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("sub_brands.id", ondelete="RESTRICT", use_alter=True,
                                       name="fk_users_sub_brand_id"), index=True)
    # Managers only: the store they sit in. They are given that store's walk-ins.
    store: Mapped[str | None] = mapped_column(String(80))
    is_active: Mapped[bool] = mapped_column(Boolean, server_default=true())
    created_at: Mapped[datetime] = created_col()
    updated_at: Mapped[datetime] = updated_col()

    admin_brands: Mapped[list["Brand"]] = relationship(  # noqa: F821
        secondary=brand_admins, back_populates="admins", order_by="Brand.name")

    @property
    def brand_ids(self) -> list[uuid.UUID]:
        return [b.id for b in self.admin_brands] if self.role == Role.admin else []
