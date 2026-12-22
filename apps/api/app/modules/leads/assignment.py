"""Who gets a lead.

Only managers at the store being visited are considered. Among them, a returning customer goes back to
the manager they dealt with before; everyone else goes to the one with the fewest active customers, ties
rotating from `SubBrand.last_assigned_user_id`. A returning customer who now visits the other store is
treated by workload there. A sub-brand with nobody to take it falls back to its owner, so check-ins never
fail. Staff can always override by choosing any manager of the sub-brand.

Callers creating a lead must hold a write lock on the sub-brand row (SELECT ... FOR UPDATE) so two
concurrent check-ins are counted one after the other.
"""
import uuid
from dataclasses import dataclass

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.modules.leads.models import Lead
from app.modules.sub_brands.models import SubBrand
from app.modules.users.models import Role, User

ACTIVE_STATUSES = ("new", "in_progress")


@dataclass
class Pick:
    user: User | None
    method: str  # previous | load | previous_unavailable
    previous: User | None = None
    existing_customer: bool = False

    @property
    def previous_unavailable(self) -> bool:
        return self.method == "previous_unavailable"


def _managers(db: Session, sb: SubBrand) -> list[User]:
    return list(db.scalars(
        select(User)
        .where(User.role == Role.manager, User.sub_brand_id == sb.id, User.is_active.is_(True))
        .order_by(User.created_at, User.id)
    ))


def eligible(db: Session, sb: SubBrand, store: str | None = None) -> list[User]:
    """Who may be given a lead: the active managers (of `store` when given, else those not yet placed in
    one), and failing that the sub-brand's active owner."""
    managers = _managers(db, sb)
    if store:
        managers = [m for m in managers if m.store == store] or [m for m in managers if m.store is None]
    if managers:
        return managers
    owner = db.get(User, sb.assigned_user_id)
    return [owner] if owner is not None and owner.is_active else []


def workload(db: Session, user_ids: list[uuid.UUID]) -> dict[uuid.UUID, int]:
    """Active customers per user. Distinct phone: a sales call followed by a visit is one customer."""
    rows = db.execute(
        select(Lead.assigned_user_id, func.count(func.distinct(Lead.phone)))
        .where(Lead.assigned_user_id.in_(user_ids), Lead.status.in_(ACTIVE_STATUSES))
        .group_by(Lead.assigned_user_id))
    return {uid: n for uid, n in rows}


def _previous_assignee(db: Session, sub_brand_id: uuid.UUID, phone: str, email: str) -> User | None:
    for column, value in ((Lead.phone, phone), (Lead.email, email)):
        if not value:
            continue
        uid = db.scalar(select(Lead.assigned_user_id).where(Lead.sub_brand_id == sub_brand_id, column == value)
                        .order_by(Lead.created_at.desc()).limit(1))
        if uid is not None:
            return db.get(User, uid)
    return None


def _least_loaded(db: Session, sb: SubBrand, people: list[User]) -> User | None:
    if not people:
        return None
    # Rotate over everyone, so taking turns at one store is not reset by the other store.
    order = [m.id for m in _managers(db, sb)]
    start = order.index(sb.last_assigned_user_id) + 1 if sb.last_assigned_user_id in order else 0
    turn = {uid: i for i, uid in enumerate(order[start:] + order[:start])}
    rotated = sorted(people, key=lambda p: turn.get(p.id, 0))
    load = workload(db, [p.id for p in people])
    return min(rotated, key=lambda p: load.get(p.id, 0))  # min keeps the first of equals


def suggest(db: Session, sb: SubBrand, phone: str, email: str, store: str | None = None) -> Pick:
    """Read only. The caller moves the rotation cursor when it actually uses a `load` pick."""
    people = eligible(db, sb, store)
    previous = _previous_assignee(db, sb.id, phone, email)
    existing = previous is not None
    if previous is not None:
        if any(p.id == previous.id for p in people):
            return Pick(previous, "previous", previous, existing)
        if previous.role == Role.sub_brand_admin:  # only ever a stand-in while there were no managers
            previous = None
    elsewhere = previous is not None and any(p.id == previous.id for p in eligible(db, sb))
    method = "previous_unavailable" if previous is not None and not elsewhere else "load"
    return Pick(_least_loaded(db, sb, people), method, previous, existing)
