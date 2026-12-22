from datetime import date, datetime, timedelta
from zoneinfo import ZoneInfo

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.access import brand_scope, sub_brand_scope
from app.core.config import get_settings
from app.modules.brands.models import Brand
from app.modules.dashboard.schemas import CountBy, DashboardSummary, DayCount
from app.modules.leads import repository
from app.modules.leads import service as leads
from app.modules.leads.models import Lead
from app.modules.sub_brands.models import SubBrand
from app.modules.users.models import Role, User


def summary(db: Session, user: User, date_from: date | None, date_to: date | None,
            store: str | None = None) -> DashboardSummary:
    tz_name = get_settings().app_timezone
    tz = ZoneInfo(tz_name)
    now = datetime.now(tz)
    today = now.date()
    start = lambda d: datetime(d.year, d.month, d.day, tzinfo=tz)
    date_to = date_to or today
    date_from = date_from or date_to - timedelta(days=29)
    if date_from > date_to:
        date_from, date_to = date_to, date_from
    # Visits only: a logged phone enquiry is not a check-in.
    visits = [Lead.channel == "walk_in", *([Lead.store == store] if store else [])]
    scope = [*repository.scope_conditions(user), *visits]
    sb_scope = sub_brand_scope(user, SubBrand.id, SubBrand.brand_id)
    in_range = [Lead.created_at >= start(date_from), Lead.created_at < start(date_to + timedelta(days=1)), *scope]

    week_start = start(today - timedelta(days=today.weekday()))
    total, t_day, t_week, t_month = db.execute(
        select(
            func.count(),
            func.count().filter(Lead.created_at >= start(today)),
            func.count().filter(Lead.created_at >= week_start),
            func.count().filter(Lead.created_at >= start(today.replace(day=1))),
        ).where(*scope)
    ).one()
    range_total = db.scalar(select(func.count()).where(*in_range)) or 0

    def grouped(ident, name, join):
        q = (select(ident, name, func.count()).select_from(Lead).join(*join)
             .where(*in_range).group_by(ident, name).order_by(func.count().desc(), name))
        return [CountBy(id=i, name=n, count=c) for i, n, c in db.execute(q)]

    by_brand = grouped(Brand.id, Brand.name, (Brand, Brand.id == Lead.brand_id))
    by_sub = _by_sub_brand(db, in_range)
    by_mgr = grouped(User.id, User.full_name, (User, User.id == Lead.assigned_user_id))

    day = func.date(func.timezone(tz_name, Lead.created_at))
    per_day = {r[0]: r[1] for r in db.execute(select(day, func.count()).where(*in_range).group_by(day))}
    daily = [DayCount(date=d, count=per_day.get(d, 0))
             for d in (date_from + timedelta(days=i) for i in range((date_to - date_from).days + 1))]

    recent = db.scalars(repository.scoped(user).where(*visits).order_by(Lead.created_at.desc()).limit(8)).unique().all()
    info = repository.repeat_info(db, list(recent))
    return DashboardSummary(
        total_leads=total, leads_today=t_day, leads_this_week=t_week, leads_this_month=t_month,
        range_leads=range_total, date_from=date_from, date_to=date_to,
        total_brands=db.scalar(select(func.count()).select_from(Brand).where(*brand_scope(user, Brand.id))) or 0,
        total_sub_brands=db.scalar(select(func.count()).select_from(SubBrand).where(*sb_scope)) or 0,
        total_managers=db.scalar(
            select(func.count()).select_from(User).where(
                User.role == Role.manager, *([User.store == store] if store else []),
                User.sub_brand_id.in_(select(SubBrand.id).where(*sb_scope)))) or 0,
        by_brand=by_brand, by_sub_brand=by_sub, by_manager=by_mgr, daily=daily,
        recent=[leads.to_out(r, info.get(r.id, (0, None))) for r in recent],
    )


def _by_sub_brand(db: Session, in_range: list) -> list[CountBy]:
    q = (select(SubBrand.id, SubBrand.name, Brand.name, func.count())
         .select_from(Lead).join(SubBrand, SubBrand.id == Lead.sub_brand_id)
         .join(Brand, Brand.id == Lead.brand_id).where(*in_range)
         .group_by(SubBrand.id, SubBrand.name, Brand.name).order_by(func.count().desc(), SubBrand.name))
    return [CountBy(id=i, name=n, group=g, count=c) for i, n, g, c in db.execute(q)]
