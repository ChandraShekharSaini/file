"""Plan limits per brand: sub-brands, store locations, and managers in each store.

How things are counted:
- sub-brands: the brand's active sub-brands.
- stores: distinct location names across them (sub-brands sharing "Hyderabad" share one store).
- people: the brand's active managers in a store. Admins don't sit in a store, so they don't count.

Any write that could raise one of these runs inside `enforce`. Only growth is refused, so a brand that
is already over a number (older data, or a lowered plan) keeps working and just can't add more.
"""
import uuid
from collections.abc import Iterator
from contextlib import contextmanager
from dataclasses import dataclass

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.exceptions import PlanLimitError
from app.modules.brands.models import Brand
from app.modules.sub_brands.models import SubBrand, SubBrandLocation
from app.modules.users.models import Role, User


@dataclass
class Usage:
    sub_brands: int
    stores: dict[str, str]  # lower-cased name -> name as written
    people: dict[str, int]  # lower-cased store name -> active managers


def usage(db: Session, brand_id: uuid.UUID) -> Usage:
    active = (SubBrand.brand_id == brand_id, SubBrand.is_active)
    sub_brands = db.scalar(select(func.count()).select_from(SubBrand).where(*active)) or 0
    names = db.scalars(select(SubBrandLocation.name).join(SubBrand)
                       .where(*active, SubBrandLocation.is_active).order_by(SubBrandLocation.name))
    store = func.lower(User.store)
    people = db.execute(select(store, func.count()).where(
        User.brand_id == brand_id, User.role == Role.manager, User.is_active, User.store.is_not(None)
    ).group_by(store))
    return Usage(sub_brands, {n.lower(): n for n in names}, {name: n for name, n in people})


@contextmanager
def enforce(db: Session, brand_id: uuid.UUID) -> Iterator[None]:
    """Wrap a change to the brand's sub-brands, locations or managers. Raises, and rolls the change
    back, if it takes the brand past its plan."""
    # Locking the brand row makes two simultaneous additions take turns, so both can't take the last place.
    name, max_sub_brands, max_stores, max_people = db.execute(
        select(Brand.name, Brand.max_sub_brands, Brand.max_stores, Brand.max_people_per_store)
        .where(Brand.id == brand_id).with_for_update()).one()
    before = usage(db, brand_id)
    yield
    db.flush()
    after = usage(db, brand_id)

    def refuse(resource: str, limit: int, message: str) -> None:
        db.rollback()
        raise PlanLimitError(f"{message} Contact our sales team to add more.", details={
            "resource": resource, "limit": limit, "sales_email": get_settings().sales_email})

    if after.sub_brands > max(max_sub_brands, before.sub_brands):
        refuse("sub_brands", max_sub_brands, f"{name}'s plan allows {max_sub_brands} sub-brands.")
    if len(after.stores) > max(max_stores, len(before.stores)):
        current = ", ".join(before.stores.values())
        refuse("stores", max_stores, f"{name}'s plan allows {max_stores} store locations"
               + (f" (now: {current})." if current else "."))
    for key, count in after.people.items():
        if count > max(max_people, before.people.get(key, 0)):
            store = after.stores.get(key, key.title())
            refuse("people", max_people, f"The {store} store already has {max_people} managers, "
                                         f"the most {name}'s plan allows.")
