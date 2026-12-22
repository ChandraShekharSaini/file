"""Row-level scoping for the role hierarchy (super_admin > admin > sub_brand_admin > manager).

Every helper returns SQLAlchemy conditions to AND onto a query, so listing, detail, export
and dashboard share one definition of "what this user may see" and cannot drift apart.
A user whose scope anchor is missing (e.g. a manager with no sub-brand) matches nothing.
"""
from sqlalchemy import ColumnElement, and_, false, or_, select
from sqlalchemy.orm import aliased

from app.modules.sub_brands.models import SubBrand
from app.modules.users.models import Role, User, brand_admins


def _admin_brands(user: User):
    return select(brand_admins.c.brand_id).where(brand_admins.c.user_id == user.id)


def _own_sub_brands(user: User):
    # Aliased so the subquery never auto-correlates with a SubBrand the caller already joined.
    own = aliased(SubBrand)
    if user.role == Role.sub_brand_admin:
        return select(own.id).where(own.assigned_user_id == user.id)
    return select(own.id).where(own.id == user.sub_brand_id)


def brand_scope(user: User, brand_id_col) -> list[ColumnElement[bool]]:
    """Brands visible to the user. `brand_id_col` is the brand id column being filtered."""
    match user.role:
        case Role.super_admin:
            return []
        case Role.admin:
            return [brand_id_col.in_(_admin_brands(user))]
        case _:  # sub brand admin / manager: the brands of the sub-brands they work in
            own = aliased(SubBrand)
            return [brand_id_col.in_(select(own.brand_id).where(own.id.in_(_own_sub_brands(user))))]


def sub_brand_scope(user: User, sub_brand_id_col, brand_id_col) -> list[ColumnElement[bool]]:
    """Sub-brands visible to the user (works on SubBrand itself and on Lead)."""
    match user.role:
        case Role.super_admin:
            return []
        case Role.admin:
            return [brand_id_col.in_(_admin_brands(user))]
        case _:
            return [sub_brand_id_col.in_(_own_sub_brands(user))]


def user_scope(actor: User) -> list[ColumnElement[bool]]:
    """Users the actor may see and manage: themselves plus everyone strictly lower in the hierarchy
    inside their tenancy (an admin's brands, a sub brand admin's sub-brands). Anyone below sees nobody."""
    match actor.role:
        case Role.super_admin:
            return []
        case Role.admin:
            return [or_(User.id == actor.id, and_(
                User.role.in_([Role.sub_brand_admin, Role.manager]),
                User.brand_id.in_(_admin_brands(actor))))]
        case Role.sub_brand_admin:
            return [or_(User.id == actor.id, and_(
                User.role == Role.manager,
                User.sub_brand_id.in_(_own_sub_brands(actor))))]
        case _:
            return [false()]
