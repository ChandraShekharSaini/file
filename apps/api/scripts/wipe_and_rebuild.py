"""
ONE-OFF, DESTRUCTIVE: wipes every row from the database, then recreates the
requested user/brand/sub-brand structure from scratch.

Run once, by hand, after explicit confirmation. Not part of the normal
seed/cli workflow.
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from sqlalchemy import text

from app.core.database import SessionLocal
from app.core.security import hash_password
from app.modules.brands import service as brands
from app.modules.brands.schemas import BrandCreate
from app.modules.sub_brands import service as sub_brands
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
    SUB_BRANDS,
    SUPER_ADMIN,
    SUPER_ADMIN_PASSWORD,
    set_password,
)

TABLES = [
    "lead_photos", "lead_files", "idempotency_keys", "leads", "audit_logs",
    "auth_sessions", "brand_admins", "users", "sub_brands", "brands",
]


def wipe(db) -> None:
    db.execute(text(f"TRUNCATE TABLE {', '.join(TABLES)} RESTART IDENTITY CASCADE"))
    db.commit()


def main() -> None:
    with SessionLocal() as db:
        print("Wiping all existing data...")
        wipe(db)

        name, email = SUPER_ADMIN
        super_admin = User(full_name=name, email=email, role=Role.super_admin,
                            password_hash=hash_password(SUPER_ADMIN_PASSWORD))
        db.add(super_admin)
        db.commit()
        print(f"  super_admin   {email}")

        brand_name, brand_desc = BRAND
        brand = brands.create(db, super_admin, BrandCreate(name=brand_name, description=brand_desc))

        ba_name, ba_email = BRAND_ADMIN
        brand_admin = users.create(db, super_admin, UserCreate(
            full_name=ba_name, email=ba_email, password=PLACEHOLDER_PASSWORD, role=Role.admin, brand_ids=[brand.id]))
        set_password(db, brand_admin, PASSWORD)
        print(f"  admin         {ba_email}")

        for sb_name, sb_desc, owner_email, managers in SUB_BRANDS:
            owner = users.create(db, brand_admin, UserCreate(
                full_name=f"{sb_name} Admin", email=owner_email,
                password=PLACEHOLDER_PASSWORD, role=Role.sub_brand_admin, brand_id=brand.id))
            set_password(db, owner, PASSWORD)
            print(f"  sub_brand_admin {owner_email}")

            sb = sub_brands.create(db, brand_admin, SubBrandCreate(
                brand_id=brand.id, name=sb_name, description=sb_desc, assigned_user_id=owner.id,
                location={"name": STORES[0]}))
            for name in STORES[1:]:
                sub_brands.add_location(db, brand_admin, sb.id, LocationIn(name=name))

            for i, (full_name, email) in enumerate(managers):
                member = users.create(db, owner, UserCreate(
                    full_name=full_name, email=email, store=STORES[i % len(STORES)],
                    password=PLACEHOLDER_PASSWORD, role=Role.manager, sub_brand_id=sb.id))
                set_password(db, member, PASSWORD)
                print(f"  manager         {email}")

        print(f"\nDone. Super admin password: {SUPER_ADMIN_PASSWORD}; all other accounts: {PASSWORD}")


if __name__ == "__main__":
    main()
