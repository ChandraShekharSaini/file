"""Single source of truth for the demo brand structure and its logins.

Shared by `python -m app.cli seed` and `scripts/wipe_and_rebuild.py` so both
produce the same accounts. Passwords are fixed here on purpose: Demo@1234 is
shorter than the API's 10-character minimum, so accounts are created with a
throwaway valid password and the real hash is written directly.
"""
import os

from app.core.security import hash_password
from app.modules.users.models import User

STORES = ("Hyderabad", "Bangalore")

PASSWORD = os.environ.get("SEED_PASSWORD") or "Demo@1234"
SUPER_ADMIN_PASSWORD = os.environ.get("SUPER_ADMIN_PASSWORD") or "Admin@1234"
# Only used to satisfy UserCreate validation; immediately replaced by set_password().
PLACEHOLDER_PASSWORD = "placeholder-not-used-0"

SUPER_ADMIN = ("Mayank", "mayank@screetract.com")
BRAND = ("SSA India", "SSA India: premium aluminium windows, doors and security solutions")
BRAND_ADMIN = ("SSA India Admin", "admin@ssaind.com")

# Per sub-brand: one sub brand admin (owns the sub-brand, required by the schema), a few managers
# (sales managers, who are given the leads).
MANAGERS_PER_SUB_BRAND = 4  # two in each store

_SUB_BRANDS = [
    ("Moon & Baker", "Engineered Elegance: premium aluminium windows and doors", "moonandbaker.com"),
    ("Tentuff", "Stay Protected: Australian-designed security doors and windows", "tentuff.com"),
]

# Real brand marks, taken from each brand's own website (their site icon, square, so it sits well in a circle).
# SSA India has no public site to take one from; it keeps its initials until a logo link is set in the UI.
SUB_BRAND_LOGOS: dict[str, str] = {
    "Moon & Baker": "https://moonandbaker.com/wp-content/uploads/2024/01/cropped-fav_icon_MB-192x192.png",
    "Tentuff": "https://tentuff.com/wp-content/uploads/2025/01/cropped-Shield-192x192.png",
}


def _team(prefix: str, label: str, count: int, domain: str, name: str) -> list[tuple[str, str]]:
    return [(f"{name} {label} {i}", f"{prefix}{i}@{domain}") for i in range(1, count + 1)]


# (sub-brand name, description, sub brand admin email, managers), where managers are (full name, email).
SUB_BRANDS = [
    (name, desc, f"admin@{domain}",
     _team("manager", "Manager", MANAGERS_PER_SUB_BRAND, domain, name))
    for name, desc, domain in _SUB_BRANDS
]


def set_password(db, user: User, password: str) -> None:
    user.password_hash = hash_password(password)
    db.commit()
