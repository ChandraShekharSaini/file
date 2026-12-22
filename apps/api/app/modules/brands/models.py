import uuid
from datetime import datetime

from sqlalchemy import Boolean, Index, Integer, String, Text, func, true
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.common.models import created_col, pk, updated_col
from app.core.database import Base
from app.modules.users.models import User, brand_admins


class Brand(Base):
    __tablename__ = "brands"

    id: Mapped[uuid.UUID] = pk()
    name: Mapped[str] = mapped_column(String(120))
    description: Mapped[str | None] = mapped_column(Text)
    # Public https URL the logo is fetched from by the browser; null = use the built-in mark.
    logo_url: Mapped[str | None] = mapped_column(String(2048))
    # Backdrop colour behind the logo (#rrggbb), for logos that need one, e.g. a white logo; null = white.
    logo_bg: Mapped[str | None] = mapped_column(String(7))
    is_active: Mapped[bool] = mapped_column(Boolean, server_default=true())
    # The plan (see limits.py). Only a super admin changes these.
    max_sub_brands: Mapped[int] = mapped_column(Integer, server_default="2")
    max_stores: Mapped[int] = mapped_column(Integer, server_default="2")
    max_people_per_store: Mapped[int] = mapped_column(Integer, server_default="5")
    created_at: Mapped[datetime] = created_col()
    updated_at: Mapped[datetime] = updated_col()

    admins: Mapped[list[User]] = relationship(
        secondary=brand_admins, back_populates="admin_brands", lazy="selectin", order_by=User.full_name)


# Policy: brand names are unique case-insensitively ("SSA India" == "ssa india").
Index("uq_brands_name_lower", func.lower(Brand.name), unique=True)
