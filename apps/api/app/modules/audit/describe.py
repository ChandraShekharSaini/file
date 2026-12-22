"""Turns raw audit rows (`brand.update`, `fields=[...]`) into plain-language text for the audit log screen.

Stored action codes never change (they are what the filters and any exports rely on); only the words shown
to people live here. Names are looked up when the log is read, so a renamed brand shows its current name.
Visitor details are never recorded, so a check-in is described by its sub-brand only.
"""
import uuid
from dataclasses import dataclass
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.modules.brands.models import Brand
from app.modules.sub_brands.models import SubBrand
from app.modules.users.models import User

ROLE_LABEL = {
    "super_admin": "Super admin", "admin": "Brand admin", "sub_brand_admin": "Sub-brand admin",
    "manager": "Manager", "receptionist": "Receptionist",  # still named in old log entries
}
FIELD_LABEL = {
    "name": "name", "full_name": "name", "email": "email address", "description": "description", "logo_url": "logo",
    "logo_bg": "logo background", "brand_id": "brand", "brand_ids": "brands", "sub_brand_id": "sub-brand",
    "sub_brand_ids": "sub-brands", "password": "password", "is_active": "status", "phone": "phone number",
    "reason": "reason", "lead_source": "lead source", "status": "status", "store": "store",
}
# code -> (label shown as the badge, tone)
LABELS: dict[str, tuple[str, str]] = {
    "user.login": ("Signed in", "neutral"),
    "user.password_change": ("Password changed", "neutral"),
    "user.password_reset": ("Password reset", "info"),
    "user.create": ("User added", "success"),
    "user.update": ("User updated", "info"),
    "user.activate": ("User activated", "success"),
    "user.deactivate": ("User deactivated", "danger"),
    "brand.create": ("Brand created", "success"),
    "brand.update": ("Brand updated", "info"),
    "brand.activate": ("Brand activated", "success"),
    "brand.limits": ("Plan limits changed", "info"),
    "brand.deactivate": ("Brand deactivated", "danger"),
    "sub_brand.create": ("Sub-brand created", "success"),
    "sub_brand.update": ("Sub-brand updated", "info"),
    "sub_brand.activate": ("Sub-brand activated", "success"),
    "sub_brand.deactivate": ("Sub-brand deactivated", "danger"),
    "sub_brand.assign": ("Owner changed", "info"),
    "lead.create": ("Visitor checked in", "success"),
    "lead.update": ("Check-in updated", "info"),
    "lead.assign": ("Check-in reassigned", "info"),
    "lead.visit": ("Visit recorded", "success"),
    "lead.import": ("Customers imported", "success"),
    "event.create": ("Event created", "success"),
    "event.update": ("Event updated", "info"),
    "lead.file_add": ("Drawing added", "success"),
    "lead.file_remove": ("Drawing removed", "danger"),
}
ENTITY_LABEL = {"user": "User", "brand": "Brand", "sub_brand": "Sub-brand", "lead": "Check-in", "event": "Event"}


@dataclass
class Names:
    user: dict[uuid.UUID, str]
    brand: dict[uuid.UUID, str]
    sub_brand: dict[uuid.UUID, str]

    def of(self, kind: str, raw: Any) -> str | None:
        try:
            return getattr(self, kind).get(uuid.UUID(str(raw)))
        except (ValueError, AttributeError, TypeError):
            return None


def _ids(rows: list[tuple[str, uuid.UUID | None, dict[str, Any]]]) -> dict[str, set[uuid.UUID]]:
    want: dict[str, set[uuid.UUID]] = {"user": set(), "brand": set(), "sub_brand": set()}

    def add(kind: str, raw: Any) -> None:
        try:
            want[kind].add(raw if isinstance(raw, uuid.UUID) else uuid.UUID(str(raw)))
        except (ValueError, TypeError):
            pass

    for etype, eid, meta in rows:
        if etype in want and eid:
            add(etype, eid)
        for key, kind in (("from_user_id", "user"), ("to_user_id", "user"), ("assigned_user_id", "user"), ("sub_brand_id", "sub_brand")):
            if meta.get(key):
                add(kind, meta[key])
    return want


def load_names(db: Session, rows: list[tuple[str, uuid.UUID | None, dict[str, Any]]]) -> Names:
    want = _ids(rows)
    users = {i: n for i, n in db.execute(select(User.id, User.full_name).where(User.id.in_(want["user"])))} if want["user"] else {}
    brands = {i: n for i, n in db.execute(select(Brand.id, Brand.name).where(Brand.id.in_(want["brand"])))} if want["brand"] else {}
    subs = {i: n for i, n in db.execute(select(SubBrand.id, SubBrand.name).where(SubBrand.id.in_(want["sub_brand"])))} if want["sub_brand"] else {}
    return Names(users, brands, subs)


def _fields(meta: dict[str, Any]) -> str:
    fields = [FIELD_LABEL.get(f, str(f).replace("_", " ")) for f in meta.get("fields", [])]
    seen = list(dict.fromkeys(fields))
    return ", ".join(seen)


def describe(action: str, entity_type: str, entity_id: uuid.UUID | None, actor_id: uuid.UUID | None,
             meta: dict[str, Any], names: Names) -> dict[str, str | None]:
    """label + tone for the badge, a one-line sentence, and the name of the thing acted on."""
    label, tone = LABELS.get(action, (action.replace(".", " ").replace("_", " ").capitalize(), "neutral"))
    target = names.of(entity_type, entity_id) if entity_id else None
    if not target and meta.get("name"):
        target = str(meta["name"])
    t = f"“{target}”" if target else f"this {ENTITY_LABEL.get(entity_type, entity_type).lower()}"
    changed = _fields(meta)
    own = entity_type == "user" and entity_id is not None and entity_id == actor_id

    text: str
    match action:
        case "user.login":
            text = "Signed in to the app"
        case "user.password_change":
            text = "Changed their own password"
        case "user.password_reset":
            text = f"Set a new password for {t}"
        case "user.create":
            role = ROLE_LABEL.get(str(meta.get("role")), str(meta.get("role") or "user"))
            text = f"Added {t} as {role.lower() if role != 'Super admin' else role}"
        case "user.update":
            what = f" ({changed})" if changed else ""
            text = f"Updated their own profile{what}" if own else f"Updated the details of {t}{what}"
        case "user.activate":
            text = f"Reactivated {t}'s account"
        case "user.deactivate":
            text = f"Deactivated {t}'s account"
        case "brand.create":
            text = f"Created the brand {t}"
        case "brand.update":
            text = f"Updated the brand {t}" + (f": {changed}" if changed else "")
        case "brand.activate" | "brand.deactivate":
            text = f"{'Deactivated' if action.endswith('.deactivate') else 'Reactivated'} the brand {t}"
        case "brand.limits":
            text = (f"Set the plan of {t} to {meta.get('sub_brands')} sub-brands, {meta.get('stores')} stores "
                    f"and {meta.get('people_per_store')} managers per store")
        case "sub_brand.create":
            owner = names.of("user", meta.get("assigned_user_id"))
            text = f"Created the sub-brand {t}" + (f", owned by {owner}" if owner else "")
        case "sub_brand.update":
            text = f"Updated the sub-brand {t}" + (f": {changed}" if changed else "")
        case "sub_brand.activate" | "sub_brand.deactivate":
            text = f"{'Deactivated' if action.endswith('.deactivate') else 'Reactivated'} the sub-brand {t}"
        case "sub_brand.assign":
            old, new = names.of("user", meta.get("from_user_id")), names.of("user", meta.get("to_user_id"))
            text = f"Changed the owner of {t}" + (f" from {old}" if old else "") + (f" to {new}" if new else "")
        case "lead.create":
            sb = names.of("sub_brand", meta.get("sub_brand_id"))
            text = f"Checked a visitor in to {sb}" if sb else "Checked a visitor in"
        case "lead.update":
            text = "Updated a check-in" + (f": {changed}" if changed else "")
        case "lead.assign":
            old, new = names.of("user", meta.get("from_user_id")), names.of("user", meta.get("to_user_id"))
            text = "Reassigned a check-in" + (f" from {old}" if old else "") + (f" to {new}" if new else "")
        case "lead.visit":
            text = "Recorded a customer visit"
        case "lead.import":
            text = (f"Imported customers into {t}: {meta.get('created', 0)} added, {meta.get('skipped', 0)} skipped, "
                    f"{meta.get('failed', 0)} failed")
        case "event.create":
            text = f"Created the event {t}"
        case "event.update":
            text = f"Updated the event {t}" + (f": {changed}" if changed else "")
        case "lead.file_add":
            text = "Added a drawing to a check-in"
        case "lead.file_remove":
            text = "Removed a drawing from a check-in"
        case _:
            text = label
    return {"label": label, "tone": tone, "description": text,
            "entity_name": None if entity_type == "lead" else target,
            "entity_label": ENTITY_LABEL.get(entity_type, entity_type.replace("_", " ").capitalize())}
