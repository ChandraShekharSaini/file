import uuid

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.access import brand_scope
from app.core.config import get_settings
from app.core.exceptions import ConflictError, NotFoundError
from app.modules.audit import service as audit
from app.modules.brands import limits
from app.modules.brands.models import Brand
from app.modules.brands.schemas import BrandCreate, BrandLimits, BrandPlan, BrandUpdate
from app.modules.users.models import User

_DUP = "A brand with this name already exists"


def get(db: Session, actor: User, brand_id: uuid.UUID) -> Brand:
    # Same answer for "missing" and "not yours", so ids can't be probed across brands.
    brand = db.scalar(select(Brand).where(Brand.id == brand_id, *brand_scope(actor, Brand.id)))
    if brand is None:
        raise NotFoundError("Brand not found")
    return brand


def list_brands(db: Session, actor: User, is_active: bool | None) -> list[Brand]:
    q = select(Brand).where(*brand_scope(actor, Brand.id)).order_by(Brand.created_at.desc(), Brand.name)
    if is_active is not None:
        q = q.where(Brand.is_active == is_active)
    return list(db.scalars(q))


def create(db: Session, actor: User, data: BrandCreate) -> Brand:
    brand = Brand(name=data.name, description=data.description, logo_url=data.logo_url, logo_bg=data.logo_bg)
    db.add(brand)
    try:
        db.flush()
    except IntegrityError:
        db.rollback()
        raise ConflictError(_DUP) from None
    audit.record(db, actor.id, "brand.create", "brand", brand.id, name=brand.name)
    db.commit()
    return brand


def update(db: Session, actor: User, brand_id: uuid.UUID, data: BrandUpdate) -> Brand:
    brand = get(db, actor, brand_id)
    changes = data.model_dump(exclude_unset=True)
    for k, v in changes.items():
        setattr(brand, k, v)
    audit.record(db, actor.id, "brand.update", "brand", brand.id, fields=sorted(changes))
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise ConflictError(_DUP) from None
    return brand


def set_status(db: Session, actor: User, brand_id: uuid.UUID, is_active: bool) -> Brand:
    brand = get(db, actor, brand_id)
    brand.is_active = is_active
    audit.record(db, actor.id, "brand.activate" if is_active else "brand.deactivate", "brand", brand.id)
    db.commit()
    return brand


def plan(db: Session, actor: User, brand_id: uuid.UUID) -> BrandPlan:
    brand, used = get(db, actor, brand_id), limits.usage(db, brand_id)
    return BrandPlan(
        limits={"sub_brands": brand.max_sub_brands, "stores": brand.max_stores,
                "people_per_store": brand.max_people_per_store},
        sub_brands_used=used.sub_brands,
        stores=[{"name": name, "people": used.people.get(key, 0)} for key, name in used.stores.items()],
        sales_email=get_settings().sales_email,
    )


def set_limits(db: Session, actor: User, brand_id: uuid.UUID, data: BrandLimits) -> BrandPlan:
    brand = get(db, actor, brand_id)
    brand.max_sub_brands, brand.max_stores = data.sub_brands, data.stores
    brand.max_people_per_store = data.people_per_store
    audit.record(db, actor.id, "brand.limits", "brand", brand.id, **data.model_dump())
    db.commit()
    return plan(db, actor, brand_id)
