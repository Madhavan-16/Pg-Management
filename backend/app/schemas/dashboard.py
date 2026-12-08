from datetime import date

from pydantic import BaseModel

from app.schemas.billing import InvoiceOut
from app.schemas.engagement import ComplaintOut, NoticeOut
from app.schemas.tenant import TenantOut, VehicleOut


class MonthlyRevenue(BaseModel):
    month: str
    billed: float
    collected: float


class BranchOccupancy(BaseModel):
    branch_id: int
    branch_name: str
    total_beds: int
    occupied_beds: int
    occupancy_rate: float


class CountByLabel(BaseModel):
    label: str
    count: int


class AdminDashboard(BaseModel):
    total_branches: int
    total_rooms: int
    total_beds: int
    occupied_beds: int
    available_beds: int
    maintenance_beds: int
    occupancy_rate: float
    active_tenants: int
    tenants_on_notice: int
    new_tenants_this_month: int
    total_vehicles: int
    current_month: date
    billed_this_month: float
    collected_this_month: float
    outstanding_dues: float
    overdue_invoices: int
    open_complaints: int
    revenue_trend: list[MonthlyRevenue]
    branch_occupancy: list[BranchOccupancy]
    complaints_by_status: list[CountByLabel]
    complaints_by_category: list[CountByLabel]
    recent_complaints: list[ComplaintOut]


class TenantDashboard(BaseModel):
    tenant: TenantOut
    outstanding_balance: float
    current_invoice: InvoiceOut | None
    recent_invoices: list[InvoiceOut]
    open_complaints: int
    vehicles: list[VehicleOut]
    latest_notices: list[NoticeOut]
    unread_notifications: int
