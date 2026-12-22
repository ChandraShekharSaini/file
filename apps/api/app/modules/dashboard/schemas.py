import uuid
from datetime import date

from pydantic import BaseModel

from app.modules.leads.schemas import LeadOut


class CountBy(BaseModel):
    id: uuid.UUID
    name: str
    group: str | None = None  # parent brand, for sub-brands
    count: int


class DayCount(BaseModel):
    date: date
    count: int


class DashboardSummary(BaseModel):
    total_leads: int
    leads_today: int
    leads_this_week: int
    leads_this_month: int
    range_leads: int
    date_from: date
    date_to: date
    total_brands: int
    total_sub_brands: int
    total_managers: int
    by_brand: list[CountBy]
    by_sub_brand: list[CountBy]
    by_manager: list[CountBy]
    daily: list[DayCount]
    recent: list[LeadOut]
