"""Imports every model so Base.metadata is complete (used by Alembic and tests)."""
from app.modules.audit.models import AuditLog  # noqa: F401
from app.modules.auth.models import AuthSession  # noqa: F401
from app.modules.brands.models import Brand  # noqa: F401
from app.modules.events.models import Event  # noqa: F401
from app.modules.leads.models import IdempotencyKey, Lead, LeadFile, LeadPhone, LeadPhoto, LeadVisit  # noqa: F401
from app.modules.notifications.models import Notification, PushSubscription  # noqa: F401
from app.modules.sub_brands.models import SubBrand  # noqa: F401
from app.modules.users.models import User  # noqa: F401
