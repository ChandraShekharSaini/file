"""Management commands: `python -m app.cli create-super-admin | seed | set-logos`."""
import argparse
import getpass
import random
import sys
from datetime import UTC, datetime, timedelta
from zoneinfo import ZoneInfo

from sqlalchemy import delete, func, select, update

from app.core.config import get_settings
from app.core.database import SessionLocal
from app.core.security import hash_password
from app.modules.brands import service as brands
from app.modules.brands.models import Brand
from app.modules.brands.schemas import BrandCreate
from app.modules.leads import service as leads
from app.modules.leads.models import IdempotencyKey, Lead
from app.modules.leads.schemas import LeadCreate
from app.modules.notifications.models import Notification
from app.modules.sub_brands import service as sub_brands
from app.modules.sub_brands.models import SubBrand
from app.modules.sub_brands.schemas import LocationIn, SubBrandCreate
from app.modules.users import service as users
from app.modules.users.models import Role, User
from app.modules.users.schemas import UserCreate
from app.seed_accounts import (
    BRAND,
    BRAND_ADMIN,
    PASSWORD,
    PLACEHOLDER_PASSWORD,
    STORES,
    SUB_BRAND_LOGOS,
    SUB_BRANDS,
    SUPER_ADMIN,
    SUPER_ADMIN_PASSWORD,
    set_password,
)


def create_super_admin(email: str, name: str, password: str) -> None:
    with SessionLocal() as db:
        if db.scalar(select(User).where(User.email == email.lower())):
            sys.exit(f"User {email} already exists")
        db.add(User(full_name=name, email=email.lower(), role=Role.super_admin,
                    password_hash=hash_password(password)))
        db.commit()
        print(f"Created super admin {email}")


# Seeding is refused in production. Accounts and passwords live in app/seed_accounts.py.
# Demo lead volume per sub-brand.
DEMO_LEAD_COUNTS = {"Moon & Baker": 28, "Tentuff": 22}

# One named showcase lead per sub-brand (plus a second for Moon & Baker).
# (full_name, email, phone, sub_brand, reason)
SEED_LEADS = [
    ("Neha Verma", "neha.verma@example.com", "+919820012345", "Moon & Baker", "Sliding window quote for 3BHK"),
    ("Vikram Rao", "vikram.rao@example.com", "+919844455667", "Moon & Baker", "Showroom visit for bi-fold doors"),
    ("Karan Mehta", "karan.mehta@example.com", "+919811122334", "Tentuff", "Security door enquiry"),
    ("Sanya Kapoor", "sanya.kapoor@example.com", "+919833344556", "Tentuff", "Window grille and mesh quote"),
]

FIRST = [
    "Aarav", "Diya", "Vivaan", "Anaya", "Aditya", "Ishita", "Arjun", "Meera", "Rohan", "Kavya",
    "Siddharth", "Tanvi", "Nikhil", "Pooja", "Manish", "Riya", "Varun", "Sneha", "Harsh", "Divya",
]
LAST = ["Iyer", "Nair", "Gupta", "Joshi", "Desai", "Bhatt", "Kulkarni", "Reddy", "Singh", "Malhotra"]

# Visit reasons keyed by sub-brand; fall back to the generic list.
REASONS = {
    "Moon & Baker": [
        "Sliding window quote", "Showroom visit", "Casement window enquiry",
        "Bi-fold door consultation", "Powder-coat finish selection",
    ],
    "Tentuff": [
        "Security door enquiry", "Window grille quote", "Site survey booking",
        "Warranty question", "Dealer meeting",
    ],
}
GENERIC_REASONS = ["General enquiry", "Scheduled appointment", "Walk-in visit", "Follow-up meeting"]


def _purge_seed_leads(db, sub_ids: dict[str, object]) -> int:
    """Remove previously seeded check-ins so re-runs can reshape per-sub-brand volumes."""
    keys = db.scalars(select(IdempotencyKey).where(IdempotencyKey.key.like("seed-%"))).all()
    lead_ids = {k.lead_id for k in keys}
    # Also clear orphaned @example.com rows from older seed shapes (no matching key).
    if sub_ids:
        lead_ids.update(db.scalars(
            select(Lead.id).where(
                Lead.sub_brand_id.in_(list(sub_ids.values())),
                Lead.email.like("%@example.com"),
            )
        ).all())
    if not lead_ids:
        return 0
    # Their alerts go too, so re-seeding doesn't leave orphaned notifications in everyone's bell.
    db.execute(delete(Notification).where(Notification.lead_id.in_(lead_ids)))
    # Idempotency keys cascade from leads; mop up any leftover seed-* keys too.
    n = db.execute(delete(Lead).where(Lead.id.in_(lead_ids))).rowcount
    db.execute(delete(IdempotencyKey).where(IdempotencyKey.key.like("seed-%")))
    db.commit()
    return n


# Lobby hours with a late-morning and a mid-afternoon peak (hour -> relative weight).
_HOUR_WEIGHTS = {9: 2, 10: 4, 11: 5, 12: 3, 13: 1, 14: 3, 15: 5, 16: 4, 17: 3, 18: 1}


def _business_moment(rng: random.Random, now_local: datetime, day_offset: int) -> datetime:
    """A stamp during lobby hours in the app timezone (never in the future), stored as UTC."""
    when = now_local - timedelta(days=day_offset)
    hour = rng.choices(list(_HOUR_WEIGHTS), weights=list(_HOUR_WEIGHTS.values()))[0]
    when = when.replace(hour=hour, minute=rng.randint(0, 59), second=rng.randint(0, 59), microsecond=0)
    if when > now_local:  # today's slot hasn't happened yet: use the previous day
        when -= timedelta(days=1)
    return when.astimezone(UTC)


def _valid_phone(rng: random.Random) -> str:
    """Generate an E.164 IN mobile that passes phonenumbers validation."""
    # 98xxxxxx / 99xxxxxx / 97xxxxxx are reliably valid under the IN numbering plan.
    prefix = rng.choice([97, 98, 99])
    return f"+91{prefix}{rng.randint(10000000, 99999999)}"


# Returning visitors, so the repeat-visit flags, filter and alerts have something to show.
# (name, visits). Visits are on different days, except the "same day" pair below.
REPEAT_VISITORS = {
    "Moon & Baker": [("Priya Nair", 5), ("Rahul Mehta", 4), ("Anita Desai", 3), ("Vikram Shah", 3),
                     ("Neha Kulkarni", 2), ("Sanjay Rao", 2), ("Meera Iyer", 2), ("Karan Malhotra", 2)],
    "Tentuff": [("Arjun Reddy", 4), ("Kavita Joshi", 3), ("Imran Qureshi", 3),
                ("Sneha Pillai", 2), ("Rohit Bansal", 2), ("Pooja Menon", 2)],
}


def seed_repeat_visitors(db, sub_ids: dict[str, object], days: int = 30) -> dict[str, int]:
    """The same person (same phone and email) checking in to the same sub-brand on several days, plus the
    awkward cases: the same phone with a new email, the same email with a new phone, and two visits on one
    day hours apart. Duplicate protection is off here because every row is created "now" and back-dated."""
    tz = ZoneInfo(get_settings().app_timezone)
    now_local = datetime.now(tz)
    made: dict[str, int] = {}
    for name, visitors in REPEAT_VISITORS.items():
        sub_id = sub_ids.get(name)
        if sub_id is None:
            continue
        slug = name.lower().replace(" ", "-")
        rng = random.Random(f"repeat:{name}:{days}")
        n = 0
        for v, (person, visits) in enumerate(visitors):
            handle = person.lower().replace(" ", ".")
            email, phone = f"{handle}.{slug}@example.com", _valid_phone(rng)
            span = max(visits + 2, days)
            offsets = sorted(rng.sample(range(0, span, 2 if span >= visits * 2 else 1), visits), reverse=True)  # oldest first, days apart
            for k, day in enumerate(offsets):
                when = _business_moment(rng, now_local, min(day, days - 1))
                this_email, this_phone, this_name = email, phone, person
                if v == 1 and k == visits - 1:      # same phone, new email on the latest visit
                    this_email = f"{handle}.work.{slug}@example.com"
                if v == 2 and k == visits - 1:      # same email, new phone
                    this_phone = _valid_phone(rng)
                if v == 3 and k > 0:                # same person, name typed differently
                    this_name = f"{person.split()[0]} {person.split()[1][0]}."
                lead, created = leads.create_checkin(
                    db, None,
                    LeadCreate(full_name=this_name, email=this_email, phone=this_phone,
                               reason=rng.choice(REASONS.get(name, GENERIC_REASONS)), sub_brand_id=sub_id),
                    f"seed-demo-repeat-{slug}-{v:02d}-{k}", dedupe=False, notify=False)[:2]
                if created:
                    db.execute(update(Lead).where(Lead.id == lead.id).values(created_at=when))
                    db.commit()
                    n += 1
            if v == 0:  # a same-day return: morning visit, then back in the afternoon
                for k, hour in enumerate((10, 16)):
                    when = now_local.replace(hour=hour, minute=15 + k, second=0, microsecond=0) - timedelta(days=1)
                    if when.weekday() >= 5:
                        when -= timedelta(days=when.weekday() - 4)
                    lead, created, _ = leads.create_checkin(
                        db, None,
                        LeadCreate(full_name=person, email=email, phone=phone, reason=rng.choice(REASONS.get(name, GENERIC_REASONS)), sub_brand_id=sub_id),
                        f"seed-demo-repeat-{slug}-sameday-{k}", dedupe=False, notify=False)
                    if created:
                        db.execute(update(Lead).where(Lead.id == lead.id).values(created_at=when.astimezone(UTC)))
                        db.commit()
                        n += 1
        made[name] = n
    return made



def seed_demo_leads(
    db,
    sub_ids: dict[str, object],
    days: int = 30,
    counts: dict[str, int] | None = None,
) -> dict[str, int]:
    """Random check-ins per sub-brand over the last `days` days (independent RNG streams,
    idempotent keys), all as public walk-ins. Returns how many new check-ins were created per sub-brand."""
    tz = ZoneInfo(get_settings().app_timezone)
    now_local = datetime.now(tz)
    counts = counts or DEMO_LEAD_COUNTS
    # A gentle ramp towards today (0.6x to 1.6x) so the "this week" tiles light up without making
    # older weeks look empty; weekends are quieter.
    day_weights = [(0.6 + (days - d) / days) * (0.35 if (now_local - timedelta(days=d)).weekday() >= 5 else 1.0)
                   for d in range(days)]
    created_by_sub: dict[str, int] = {}

    for name, count in counts.items():
        sub_id = sub_ids.get(name)
        if sub_id is None:
            continue
        slug = name.lower().replace(" ", "-")
        # Separate stream per sub-brand, so payloads stay stable even if the set of brands changes.
        rng = random.Random(f"seed:{name}:{days}")
        made = 0
        for i in range(count):
            person = f"{rng.choice(FIRST)} {rng.choice(LAST)}"
            email = f"{person.lower().replace(' ', '.')}.{slug}.{i:03d}@example.com"
            phone = _valid_phone(rng)
            reason = rng.choice(REASONS.get(name, GENERIC_REASONS))
            day = rng.choices(range(days), weights=day_weights)[0]
            when = _business_moment(rng, now_local, day)
            lead, created = leads.create(
                db, None,
                LeadCreate(full_name=person, email=email, phone=phone, reason=reason, sub_brand_id=sub_id),
                f"seed-demo-{slug}-{i:04d}", notify=False,
            )
            if created:
                db.execute(update(Lead).where(Lead.id == lead.id).values(created_at=when))
                db.commit()
                made += 1
        created_by_sub[name] = made
    for name, n in seed_repeat_visitors(db, sub_ids, days).items():
        created_by_sub[name] = created_by_sub.get(name, 0) + n
    return created_by_sub


def seed() -> None:
    if get_settings().is_production:
        sys.exit("Refusing to seed dummy data in production")
    with SessionLocal() as db:
        by_email: dict[str, User] = {}

        def ensure(name: str, email: str, role: Role, actor: User, **placement) -> User:
            """Create the account if missing, and always (re)set its fixed demo password."""
            user = db.scalar(select(User).where(User.email == email))
            if user is None:
                user = users.create(db, actor, UserCreate(
                    full_name=name, email=email, password=PLACEHOLDER_PASSWORD, role=role, **placement))
            set_password(db, user, PASSWORD)
            by_email[email] = user
            return user

        sa_name, sa_email = SUPER_ADMIN
        super_admin = db.scalar(select(User).where(User.email == sa_email))
        if super_admin is None:
            super_admin = User(full_name=sa_name, email=sa_email, role=Role.super_admin,
                               password_hash=hash_password(SUPER_ADMIN_PASSWORD))
            db.add(super_admin)
            db.commit()
        else:
            set_password(db, super_admin, SUPER_ADMIN_PASSWORD)
        by_email[sa_email] = super_admin

        brand_name, brand_desc = BRAND
        brand = db.scalar(select(Brand).where(Brand.name.ilike(brand_name)))
        if brand is None:
            brand = brands.create(db, super_admin, BrandCreate(name=brand_name, description=brand_desc))
        elif not brand.description:
            brand.description = brand_desc
            db.commit()

        brand_admin = ensure(*BRAND_ADMIN, Role.admin, super_admin, brand_ids=[brand.id])

        for sb_name, description, owner_email, managers in SUB_BRANDS:
            owner = ensure(f"{sb_name} Admin", owner_email, Role.sub_brand_admin, brand_admin, brand_id=brand.id)
            sb = db.scalar(select(SubBrand).where(SubBrand.brand_id == brand.id, SubBrand.name == sb_name))
            if sb is None:
                sb = sub_brands.create(db, brand_admin, SubBrandCreate(
                    brand_id=brand.id, name=sb_name, description=description, assigned_user_id=owner.id,
                    location={"name": STORES[0]}))
            elif not sb.description:
                sb.description = description
                db.commit()
            for name in STORES:
                if not any(x.name == name for x in sb.locations):
                    sub_brands.add_location(db, brand_admin, sb.id, LocationIn(name=name))
            for i, (rc_name, rc_email) in enumerate(managers):
                store = STORES[i % len(STORES)]
                ensure(rc_name, rc_email, Role.manager, owner, sub_brand_id=sb.id, store=store).store = store
            db.commit()

        ids = {sb.name: sb.id for sb in db.scalars(select(SubBrand).where(SubBrand.brand_id == brand.id)).unique()}
        purged = _purge_seed_leads(db, ids)

        for i, (name, email, phone, sb_name, reason) in enumerate(SEED_LEADS):
            leads.create(db, None, LeadCreate(
                full_name=name, email=email, phone=phone, reason=reason, sub_brand_id=ids[sb_name]),
                f"seed-lead-{i:04d}", notify=False)

        seed_demo_leads(db, ids)

        named = {name: 0 for name in DEMO_LEAD_COUNTS}
        for *_rest, sb_name, _reason in SEED_LEADS:
            named[sb_name] = named.get(sb_name, 0) + 1
        print(f"Seeded. Super admin password: {SUPER_ADMIN_PASSWORD}; all other accounts: {PASSWORD}")
        if purged:
            print(f"  purged {purged} previously seeded check-ins")
        for email, user in by_email.items():
            print(f"  {user.role.value:<13} {email}")
        for name, demo in DEMO_LEAD_COUNTS.items():
            total = db.scalar(select(func.count()).select_from(Lead).where(Lead.sub_brand_id == ids[name])) or 0
            seeded = demo + named.get(name, 0)
            extra = total - seeded
            note = f"; +{extra} existing" if extra else ""
            print(f"  {name:<13} {seeded} seeded ({demo} demo + {named.get(name, 0)} named){note}")


def set_logos() -> None:
    """Fill in missing sub-brand logos from `SUB_BRAND_LOGOS`. Never overwrites a logo someone already set."""
    with SessionLocal() as db:
        changed = 0
        for sb in db.scalars(select(SubBrand)).unique():
            url = SUB_BRAND_LOGOS.get(sb.name)
            if url and not sb.logo_url:
                sb.logo_url = url
                changed += 1
                print(f"  logo set: {sb.name}")
        db.commit()
        print(f"Done. {changed} sub-brand logo(s) set.")


def main() -> None:
    p = argparse.ArgumentParser(prog="app.cli")
    sub = p.add_subparsers(dest="cmd", required=True)
    a = sub.add_parser("create-super-admin", aliases=["create-admin"])
    a.add_argument("--email", required=True)
    a.add_argument("--name", required=True)
    sub.add_parser("seed")
    sub.add_parser("set-logos")
    args = p.parse_args()
    if args.cmd in ("create-super-admin", "create-admin"):
        create_super_admin(args.email, args.name, getpass.getpass("Password (min 10 chars): "))
    elif args.cmd == "set-logos":
        set_logos()
    else:
        seed()


if __name__ == "__main__":
    main()
