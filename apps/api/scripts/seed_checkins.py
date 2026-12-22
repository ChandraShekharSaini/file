"""Seed random dummy check-ins for Moon & Baker and Tentuff over the last N days.

Safe to re-run: earlier seeded check-ins (`seed-*` idempotency keys and @example.com leads in
these sub-brands) are replaced, real check-ins are left alone. Reads DATABASE_URL from .env.

    .venv/bin/python scripts/seed_checkins.py [--days 30] [--moon-baker N] [--tentuff N] [--only Tentuff]
"""
import argparse
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from sqlalchemy import func, select

from app.cli import _purge_seed_leads, seed_demo_leads
from app.core.database import SessionLocal
from app.modules.leads.models import Lead
from app.modules.sub_brands.models import SubBrand


def main() -> None:
    p = argparse.ArgumentParser()
    p.add_argument("--days", type=int, default=30)
    p.add_argument("--moon-baker", type=int, help="check-ins to create (default: 3 a day)")
    p.add_argument("--tentuff", type=int, help="check-ins to create (default: about 2 a day)")
    p.add_argument("--only", choices=["Moon & Baker", "Tentuff"], help="add to one sub-brand and delete nothing")
    args = p.parse_args()
    counts = {"Moon & Baker": args.moon_baker or args.days * 3, "Tentuff": args.tentuff or round(args.days * 2.2)}
    if args.only:
        counts = {args.only: counts[args.only]}

    with SessionLocal() as db:
        subs = {sb.name: sb for sb in db.scalars(select(SubBrand)).unique()}
        missing = [n for n in counts if n not in subs]
        if missing:
            sys.exit(f"Missing sub-brand(s): {', '.join(missing)}. Run scripts/wipe_and_rebuild.py first.")
        ids = {n: subs[n].id for n in counts}
        purged = 0 if args.only else _purge_seed_leads(db, ids)
        made = seed_demo_leads(db, ids, days=args.days, counts=counts)

        print(f"Replaced {purged} earlier seeded check-ins. Created, over the last {args.days} days:")
        for n in counts:
            total = db.scalar(select(func.count()).select_from(Lead).where(Lead.sub_brand_id == ids[n]))
            print(f"  {n:<13} +{made[n]} (total {total})")


if __name__ == "__main__":
    main()
