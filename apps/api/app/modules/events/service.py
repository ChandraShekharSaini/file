import uuid
from decimal import Decimal

from sqlalchemy import case, func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.access import sub_brand_scope
from app.core.exceptions import ConflictError, NotFoundError
from app.modules.audit import service as audit
from app.modules.brands.models import Brand
from app.modules.events.models import Event
from app.modules.events.schemas import (
    Bucket,
    DayCount,
    EventCreate,
    EventDetail,
    EventOut,
    EventUpdate,
)
from app.modules.leads.models import Lead
from app.modules.leads.repository import scope_conditions
from app.modules.sub_brands.models import SubBrand
from app.modules.users.models import User

_DUP = "This sub-brand already has an event with this name"
_STATUS_ORDER = ("new", "in_progress", "won", "lost")
_STATUS_NAME = {"new": "New", "in_progress": "In progress", "won": "Won", "lost": "Lost"}


def _visible(actor: User) -> list:
    return sub_brand_scope(actor, Event.sub_brand_id, Event.brand_id)


def get(db: Session, actor: User, event_id: uuid.UUID) -> Event:
    # Same answer for "missing" and "not yours".
    ev = db.scalar(select(Event).where(Event.id == event_id, *_visible(actor)))
    if ev is None:
        raise NotFoundError("Event not found")
    return ev


def _out(ev: Event, sb: SubBrand, brand: Brand, total: int, won: int) -> EventOut:
    return EventOut(
        id=ev.id, name=ev.name, venue=ev.venue, starts_on=ev.starts_on, ends_on=ev.ends_on, is_active=ev.is_active,
        brand={"id": brand.id, "name": brand.name}, sub_brand={"id": sb.id, "name": sb.name},
        lead_count=total, won_count=won, created_at=ev.created_at)


def _counts(db: Session, actor: User, event_ids: list[uuid.UUID]) -> dict[uuid.UUID, tuple[int, int]]:
    rows = db.execute(
        select(Lead.event_id, func.count(), func.count(case((Lead.status == "won", 1))))
        .where(Lead.event_id.in_(event_ids), *scope_conditions(actor)).group_by(Lead.event_id))
    return {i: (n, w) for i, n, w in rows}


def list_events(db: Session, actor: User, *, sub_brand_id: uuid.UUID | None = None,
                is_active: bool | None = None) -> list[EventOut]:
    q = (select(Event, SubBrand, Brand).join(SubBrand, SubBrand.id == Event.sub_brand_id)
         .join(Brand, Brand.id == Event.brand_id).where(*_visible(actor))
         .order_by(Event.starts_on.desc().nulls_last(), Event.created_at.desc()))
    if sub_brand_id:
        q = q.where(Event.sub_brand_id == sub_brand_id)
    if is_active is not None:
        q = q.where(Event.is_active.is_(is_active))
    rows = db.execute(q).all()
    counts = _counts(db, actor, [r.Event.id for r in rows])
    return [_out(r.Event, r.SubBrand, r.Brand, *counts.get(r.Event.id, (0, 0))) for r in rows]


def create(db: Session, actor: User, data: EventCreate) -> Event:
    sb = db.scalar(select(SubBrand).where(
        SubBrand.id == data.sub_brand_id, *sub_brand_scope(actor, SubBrand.id, SubBrand.brand_id)))
    if sb is None:
        raise NotFoundError("Sub-brand not found")
    ev = Event(brand_id=sb.brand_id, sub_brand_id=sb.id, name=data.name, venue=data.venue,
               starts_on=data.starts_on, ends_on=data.ends_on, created_by=actor.id)
    db.add(ev)
    try:
        db.flush()
    except IntegrityError:
        db.rollback()
        raise ConflictError(_DUP) from None
    audit.record(db, actor.id, "event.create", "event", ev.id, name=ev.name, sub_brand_id=str(sb.id))
    db.commit()
    db.refresh(ev)
    return ev


def update(db: Session, actor: User, event_id: uuid.UUID, data: EventUpdate) -> Event:
    ev = get(db, actor, event_id)
    changes = {k: v for k, v in data.model_dump(exclude_unset=True).items() if getattr(ev, k) != v}
    for k, v in changes.items():
        setattr(ev, k, v)
    if ev.starts_on and ev.ends_on and ev.ends_on < ev.starts_on:
        db.rollback()
        raise ConflictError("The end date cannot be before the start date")
    if changes:
        audit.record(db, actor.id, "event.update", "event", ev.id, name=ev.name, fields=sorted(changes),
                     sub_brand_id=str(ev.sub_brand_id))
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise ConflictError(_DUP) from None
    db.refresh(ev)
    return ev


def detail(db: Session, actor: User, event_id: uuid.UUID) -> EventDetail:
    ev = get(db, actor, event_id)
    sb, brand = db.get(SubBrand, ev.sub_brand_id), db.get(Brand, ev.brand_id)
    mine = [Lead.event_id == ev.id, *scope_conditions(actor)]

    status = dict(db.execute(select(Lead.status, func.count()).where(*mine).group_by(Lead.status)).all())
    source = db.execute(select(Lead.lead_source, func.count()).where(*mine).group_by(Lead.lead_source)
                        .order_by(func.count().desc())).all()
    manager = db.execute(
        select(User.id, User.full_name, func.count()).select_from(Lead)
        .join(User, User.id == Lead.assigned_user_id).where(*mine)
        .group_by(User.id, User.full_name).order_by(func.count().desc(), User.full_name)).all()
    day = func.date(Lead.created_at)
    daily = db.execute(select(day, func.count()).where(*mine).group_by(day).order_by(day)).all()
    quoted, ordered = db.execute(
        select(func.coalesce(func.sum(Lead.quotation_value), 0), func.coalesce(func.sum(Lead.order_value), 0))
        .where(*mine)).one()

    total = sum(status.values())
    return EventDetail(
        **_out(ev, sb, brand, total, status.get("won", 0)).model_dump(),
        # leads from before status tracking have no status; they count in the total only
        by_status=[Bucket(key=k, name=_STATUS_NAME[k], count=status.get(k, 0)) for k in _STATUS_ORDER],
        by_source=[Bucket(key=s or "unknown", name=s or "Not given", count=n) for s, n in source],
        by_manager=[Bucket(key=str(i), name=n, count=c) for i, n, c in manager],
        daily=[DayCount(date=d, count=n) for d, n in daily],
        quotation_total=Decimal(quoted), order_total=Decimal(ordered))
