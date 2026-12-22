import uuid
from contextlib import nullcontext

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, selectinload

from app.core.access import brand_scope, sub_brand_scope, user_scope
from app.core.exceptions import (
    BusinessRuleError,
    ConflictError,
    NotFoundError,
    PermissionDeniedError,
)
from app.core.security import hash_password
from app.modules.audit import service as audit
from app.modules.brands import limits
from app.modules.brands.models import Brand
from app.modules.sub_brands.models import SubBrand
from app.modules.users.models import Role, User
from app.modules.users.schemas import UserCreate, UserUpdate


def get(db: Session, actor: User, user_id: uuid.UUID) -> User:
    """A user is visible to themselves and to anyone above them whose scope covers them."""
    q = select(User).where(User.id == user_id)
    if actor.id != user_id:
        q = q.where(*user_scope(actor))
    user = db.scalar(q)
    if user is None:
        raise NotFoundError("User not found")
    return user


def list_users(db: Session, actor: User, role: Role | None, is_active: bool | None,
               brand_id: uuid.UUID | None = None, sub_brand_id: uuid.UUID | None = None) -> list[User]:
    q = (select(User).where(*user_scope(actor)).options(selectinload(User.admin_brands))
         .order_by(User.created_at.desc(), User.full_name))
    if role:
        q = q.where(User.role == role)
    if is_active is not None:
        q = q.where(User.is_active == is_active)
    if brand_id:
        q = q.where(User.brand_id == brand_id)
    if sub_brand_id:
        q = q.where(User.sub_brand_id == sub_brand_id)
    return list(db.scalars(q))


def _brand(db: Session, actor: User, brand_id: uuid.UUID) -> Brand:
    brand = db.scalar(select(Brand).where(Brand.id == brand_id, *brand_scope(actor, Brand.id)))
    if brand is None:
        raise BusinessRuleError("Brand does not exist")
    return brand


def _sub_brand(db: Session, actor: User, sub_brand_id: uuid.UUID) -> SubBrand:
    sb = db.scalar(select(SubBrand).where(
        SubBrand.id == sub_brand_id, *sub_brand_scope(actor, SubBrand.id, SubBrand.brand_id)))
    if sb is None:
        raise BusinessRuleError("Sub-brand does not exist")
    return sb


def _check_store(db: Session, sub_brand_id: uuid.UUID, store: str) -> None:
    if not db.get(SubBrand, sub_brand_id).has_store(store):
        raise BusinessRuleError("Choose one of this sub-brand's store locations")


def _seat(db: Session, role: Role, brand_id: uuid.UUID | None):
    """Managers take a place in a store, so changes to them are checked against the brand's plan."""
    return limits.enforce(db, brand_id) if role == Role.manager else nullcontext()


def _admin_brands(db: Session, actor: User, brand_ids: list[uuid.UUID]) -> list[Brand]:
    ids = set(brand_ids)
    if not ids:
        raise BusinessRuleError("An admin must be assigned to at least one brand")
    # Scoped, so a (super) admin can only hand out brands they themselves can see.
    brands = list(db.scalars(select(Brand).where(Brand.id.in_(ids), *brand_scope(actor, Brand.id))))
    if len(brands) != len(ids):
        raise BusinessRuleError("One or more brands do not exist")
    return brands


def _placement(db: Session, actor: User, role: Role, brand_ids: list[uuid.UUID] | None,
               brand_id: uuid.UUID | None, sub_brand_id: uuid.UUID | None) -> dict:
    """Validates where the user sits in the hierarchy and returns the columns/relations to set."""
    if role == Role.super_admin:
        return {}
    if role == Role.admin:
        return {"admin_brands": _admin_brands(db, actor, brand_ids or [])}
    if role == Role.sub_brand_admin:
        if brand_id is None:
            raise BusinessRuleError("A sub brand admin must belong to a brand")
        return {"brand_id": _brand(db, actor, brand_id).id}
    if sub_brand_id is None:  # managers work in exactly one sub-brand
        raise BusinessRuleError("A manager must be assigned to a sub-brand")
    sb = _sub_brand(db, actor, sub_brand_id)
    return {"sub_brand_id": sb.id, "brand_id": sb.brand_id}


def create(db: Session, actor: User, data: UserCreate) -> User:
    # super_admin may create any tier; everyone else only strictly below themselves.
    if actor.role != Role.super_admin and not actor.role.outranks(data.role):
        raise PermissionDeniedError(f"You cannot create a {data.role.value.replace('_', ' ')}")
    place = _placement(db, actor, data.role, data.brand_ids, data.brand_id, data.sub_brand_id)
    if data.role == Role.manager:
        if data.store is None:
            raise BusinessRuleError("Choose the manager's store")
        _check_store(db, place["sub_brand_id"], data.store)
        place["store"] = data.store
    user = User(
        full_name=data.full_name, email=data.email.strip().lower(),
        password_hash=hash_password(data.password), role=data.role, **place,
    )
    try:
        with _seat(db, user.role, user.brand_id):
            db.add(user)
        db.flush()
    except IntegrityError:
        db.rollback()
        raise ConflictError("A user with this email already exists") from None
    audit.record(db, actor.id, "user.create", "user", user.id, role=user.role.value)
    db.commit()
    return user


def update(db: Session, actor: User, user_id: uuid.UUID, data: UserUpdate) -> User:
    user = get(db, actor, user_id)
    changes = data.model_dump(exclude_unset=True)
    if "password" in changes:
        user.password_hash = hash_password(changes.pop("password"))
        audit.record(db, actor.id, "user.password_reset", "user", user.id)
    if "email" in changes:
        changes["email"] = changes["email"].strip().lower()
    if "store" in changes and (user.role != Role.manager or changes["store"] is None):
        del changes["store"]  # only managers have a store, and it can be moved but not removed

    placement = {k: changes.pop(k) for k in ("brand_ids", "brand_id", "sub_brand_id") if k in changes}
    if placement:
        if user.id == actor.id:
            raise PermissionDeniedError("You cannot change your own placement")
        # Only the field that matters for this role may be changed; the rest is ignored by role.
        if user.role == Role.admin:
            changes["admin_brands"] = _admin_brands(db, actor, placement.get("brand_ids") or [])
        elif user.role == Role.sub_brand_admin and "brand_id" in placement:
            if placement["brand_id"] != user.brand_id and db.scalar(
                    select(SubBrand.id).where(SubBrand.assigned_user_id == user.id).limit(1)):
                raise BusinessRuleError("Reassign this sub brand admin's sub-brands before moving them to another brand")
            changes["brand_id"] = _brand(db, actor, placement["brand_id"]).id
        elif user.role == Role.manager and "sub_brand_id" in placement:
            sb = _sub_brand(db, actor, placement["sub_brand_id"])
            changes.update(sub_brand_id=sb.id, brand_id=sb.brand_id)

    store = changes.get("store", user.store)
    sub_brand_id = changes.get("sub_brand_id", user.sub_brand_id)
    if user.role == Role.manager and store and (store, sub_brand_id) != (user.store, user.sub_brand_id):
        _check_store(db, sub_brand_id, store)

    try:
        with _seat(db, user.role, changes.get("brand_id", user.brand_id)):
            for k, v in changes.items():
                setattr(user, k, v)
        audit.record(db, actor.id, "user.update", "user", user.id, fields=sorted(changes))
        db.commit()
    except IntegrityError:
        db.rollback()
        raise ConflictError("A user with this email already exists") from None
    return user


def set_status(db: Session, actor: User, user_id: uuid.UUID, is_active: bool) -> User:
    user = get(db, actor, user_id)
    if not is_active:
        if user.id == actor.id:
            raise ConflictError("You cannot deactivate your own account")
        blocking = list(
            db.scalars(
                select(SubBrand.name).where(
                    SubBrand.assigned_user_id == user.id, SubBrand.is_active.is_(True)
                )
            )
        )
        if blocking:
            raise ConflictError(
                "Reassign this sub brand admin's active sub-brands before deactivating",
                details={"sub_brands": blocking},
            )
    with _seat(db, user.role, user.brand_id):
        user.is_active = is_active
    audit.record(db, actor.id, "user.activate" if is_active else "user.deactivate", "user", user.id)
    db.commit()
    return user
