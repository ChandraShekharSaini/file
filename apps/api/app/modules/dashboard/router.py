from datetime import date

from fastapi import APIRouter

from app.common.responses import ApiResponse
from app.core.permissions import CurrentUser, Db
from app.modules.dashboard import service
from app.modules.dashboard.schemas import DashboardSummary
from app.modules.users.models import Store

router = APIRouter(prefix="/dashboard", tags=["dashboard"])


@router.get("/summary", response_model=ApiResponse[DashboardSummary])
def summary(user: CurrentUser, db: Db, date_from: date | None = None, date_to: date | None = None,
            store: Store | None = None):
    """Aggregates run in SQL and respect the same lead scoping as the lead list."""
    return ApiResponse(data=service.summary(db, user, date_from, date_to, store))
