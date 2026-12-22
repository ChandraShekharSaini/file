"""Global search across everything the caller may open.

Every group reuses the same row scoping as the pages themselves (access.py and the lead
repository), so a result can never leak a row the caller could not see in the list view.
A group is only returned for roles that have a page to open it, so every hit is clickable.
"""
from sqlalchemy import Select, func, or_, select
from sqlalchemy.orm import Session, selectinload

from app.core.access import brand_scope, sub_brand_scope, user_scope
from app.modules.brands.models import Brand
from app.modules.leads import repository
from app.modules.leads.models import Lead
from app.modules.search.schemas import SearchGroup, SearchHit, SearchResults
from app.modules.sub_brands.models import SubBrand
from app.modules.users.models import Role, User

ROLE_LABEL = {
    Role.super_admin: "Super admin", Role.admin: "Admin", Role.sub_brand_admin: "Sub brand admin",
    Role.manager: "Manager",
}


def _like(term: str) -> str:
    return "%" + term.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%"


def _run(db: Session, q: Select, limit: int):
    total = db.scalar(select(func.count()).select_from(q.order_by(None).subquery())) or 0
    return total, list(db.scalars(q.limit(limit)).unique())


def _check_ins(db: Session, user: User, like: str, limit: int) -> SearchGroup:
    q = repository.scoped(user).where(or_(
        Lead.full_name.ilike(like), Lead.email.ilike(like), Lead.phone.ilike(like), Lead.reason.ilike(like),
    )).order_by(Lead.created_at.desc(), Lead.id)
    total, rows = _run(db, q, limit)
    hits = [SearchHit(id=r.id, title=r.full_name, subtitle=f"{r.sub_brand.name} · {r.email or r.phone}",
                      meta=r.created_at.date().isoformat(), ref=r.email) for r in rows]
    return SearchGroup(kind="check_in", label="Check-ins", total=total, hits=hits)


def _sub_brands(db: Session, user: User, like: str, limit: int) -> SearchGroup:
    q = (select(SubBrand).where(*sub_brand_scope(user, SubBrand.id, SubBrand.brand_id),
                                or_(SubBrand.name.ilike(like), SubBrand.description.ilike(like)))
         .order_by(SubBrand.name))
    total, rows = _run(db, q, limit)
    hits = [SearchHit(id=r.id, title=r.name, subtitle=r.brand.name,
                      meta=None if r.is_active else "Inactive") for r in rows]
    return SearchGroup(kind="sub_brand", label="Sub-brands", total=total, hits=hits)


def _brands(db: Session, user: User, like: str, limit: int) -> SearchGroup:
    q = (select(Brand).where(*brand_scope(user, Brand.id), or_(Brand.name.ilike(like), Brand.description.ilike(like)))
         .order_by(Brand.name))
    total, rows = _run(db, q, limit)
    hits = [SearchHit(id=r.id, title=r.name, subtitle=r.description, meta=None if r.is_active else "Inactive")
            for r in rows]
    return SearchGroup(kind="brand", label="Brands", total=total, hits=hits)


def _people(db: Session, user: User, like: str, limit: int) -> SearchGroup:
    q = (select(User).where(*user_scope(user), or_(User.full_name.ilike(like), User.email.ilike(like)))
         .options(selectinload(User.admin_brands)).order_by(User.full_name))
    total, rows = _run(db, q, limit)
    hits = [SearchHit(id=r.id, title=r.full_name, subtitle=r.email,
                      meta=ROLE_LABEL[r.role] + ("" if r.is_active else " · Inactive")) for r in rows]
    return SearchGroup(kind="person", label="People", total=total, hits=hits)


def search(db: Session, user: User, term: str, limit: int = 5) -> SearchResults:
    like = _like(term.strip())
    groups = [_check_ins(db, user, like, limit)]
    if user.role.rank >= Role.sub_brand_admin.rank:  # sub-brand and team pages start here
        groups.append(_sub_brands(db, user, like, limit))
        groups.append(_people(db, user, like, limit))
    if user.role == Role.super_admin:  # the brand pages are super admin only
        groups.insert(1, _brands(db, user, like, limit))
    return SearchResults(query=term.strip(), groups=[g for g in groups if g.total])
