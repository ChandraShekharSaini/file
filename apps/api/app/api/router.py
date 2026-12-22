from fastapi import APIRouter

from app.modules.audit.router import router as audit
from app.modules.auth.router import router as auth
from app.modules.brands.router import router as brands
from app.modules.dashboard.router import router as dashboard
from app.modules.events.router import router as events
from app.modules.leads.router import router as leads
from app.modules.notifications.router import router as notifications
from app.modules.reports.router import router as reports
from app.modules.search.router import router as search
from app.modules.sub_brands.router import public_router as public
from app.modules.sub_brands.router import router as sub_brands
from app.modules.users.router import router as users

api_router = APIRouter(prefix="/api/v1")
for r in (auth, users, brands, sub_brands, public, leads, reports, dashboard, audit, search, notifications, events):
    api_router.include_router(r)
