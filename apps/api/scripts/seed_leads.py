"""One-off: add demo check-in leads to each of the 4 sub-brands created by wipe_and_rebuild.py.

Reuses the name/phone/reason generators and business-hours timestamp logic from app.cli,
for the sub-brands as they exist in the database.
"""
import os
import random
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from datetime import datetime
from zoneinfo import ZoneInfo

from sqlalchemy import select, update

from app.cli import FIRST, GENERIC_REASONS, LAST, REASONS, _business_moment, _valid_phone
from app.core.config import get_settings
from app.core.database import SessionLocal
from app.modules.leads import service as leads
from app.modules.leads.models import Lead
from app.modules.leads.schemas import LeadCreate
from app.modules.sub_brands.models import SubBrand

# (sub-brand name, demo lead count) -- same volumes as the original cli.py seed shape.
SUB_BRAND_COUNTS = [
    ("Moon & Baker", 28),
    ("Tentuff", 22),
]


def main() -> None:
    tz = ZoneInfo(get_settings().app_timezone)
    now_local = datetime.now(tz)
    day_weights = list(range(30, 0, -1))

    with SessionLocal() as db:
        total_created = 0
        for sb_name, count in SUB_BRAND_COUNTS:
            sb = db.scalar(select(SubBrand).where(SubBrand.name == sb_name))
            if sb is None:
                print(f"  skip: sub-brand {sb_name!r} not found")
                continue
            slug = sb_name.lower().replace(" ", "-")
            rng = random.Random(f"demo-leads:{sb_name}")
            created_here = 0
            for i in range(count):
                person = f"{rng.choice(FIRST)} {rng.choice(LAST)}"
                email = f"{person.lower().replace(' ', '.')}.{slug}.{i:03d}@example.com"
                phone = _valid_phone(rng)
                reason = rng.choice(REASONS.get(sb_name, GENERIC_REASONS))
                day = rng.choices(range(30), weights=day_weights)[0]
                when = _business_moment(rng, now_local, day)
                lead, created = leads.create(
                    db, None,
                    LeadCreate(full_name=person, email=email, phone=phone, reason=reason, sub_brand_id=sb.id),
                    f"demo-{slug}-{i:04d}", notify=False,
                )
                if created:
                    db.execute(update(Lead).where(Lead.id == lead.id).values(created_at=when))
                    db.commit()
                    created_here += 1
            print(f"  {sb_name:<16} {created_here} leads")
            total_created += created_here

        print(f"\nDone. {total_created} leads created.")


if __name__ == "__main__":
    main()
