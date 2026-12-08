from fastapi import APIRouter
from sqlalchemy import func, select

from app.api.deps import CurrentTenant, DbSession
from app.core.exceptions import NotFoundError
from app.models import Complaint, Invoice, Notification, Payment
from app.models.enums import ComplaintStatus, InvoiceStatus
from app.schemas.billing import InvoiceDetail, InvoiceOut, PaymentOut
from app.schemas.dashboard import TenantDashboard
from app.schemas.engagement import NoticeOut
from app.schemas.tenant import TenantOut, VehicleOut
from app.services.billing import mark_overdue_invoices
from app.services.common import money

from .notices import visible_notices_stmt

router = APIRouter(prefix="/me", tags=["Tenant Self-Service"])


@router.get("/tenant", response_model=TenantOut, summary="Current tenant's profile, room and bed")
def my_profile(tenant: CurrentTenant):
    return tenant


@router.get("/dashboard", response_model=TenantDashboard)
def my_dashboard(tenant: CurrentTenant, db: DbSession):
    mark_overdue_invoices(db)
    invoices = db.scalars(
        select(Invoice)
        .where(Invoice.tenant_id == tenant.id, Invoice.status != InvoiceStatus.CANCELLED)
        .order_by(Invoice.billing_month.desc())
    ).all()
    outstanding = sum((money(i.balance) for i in invoices), money(0))
    open_complaints = db.scalar(
        select(func.count(Complaint.id)).where(
            Complaint.tenant_id == tenant.id,
            Complaint.status.in_([ComplaintStatus.OPEN, ComplaintStatus.IN_PROGRESS]),
        )
    )
    unread = db.scalar(
        select(func.count(Notification.id)).where(
            Notification.user_id == tenant.user_id, Notification.is_read.is_(False)
        )
    )
    notices = db.scalars(visible_notices_stmt(tenant.user).limit(5)).all()
    return TenantDashboard(
        tenant=TenantOut.model_validate(tenant),
        outstanding_balance=float(outstanding),
        current_invoice=InvoiceOut.model_validate(invoices[0]) if invoices else None,
        recent_invoices=[InvoiceOut.model_validate(i) for i in invoices[:6]],
        open_complaints=open_complaints or 0,
        vehicles=[VehicleOut.model_validate(v) for v in tenant.vehicles if v.is_active],
        latest_notices=[NoticeOut.model_validate(n) for n in notices],
        unread_notifications=unread or 0,
    )


@router.get("/invoices", response_model=list[InvoiceOut])
def my_invoices(tenant: CurrentTenant, db: DbSession):
    mark_overdue_invoices(db)
    return db.scalars(
        select(Invoice).where(Invoice.tenant_id == tenant.id).order_by(Invoice.billing_month.desc())
    ).all()


@router.get("/invoices/{invoice_id}", response_model=InvoiceDetail)
def my_invoice(invoice_id: int, tenant: CurrentTenant, db: DbSession):
    invoice = db.get(Invoice, invoice_id)
    if invoice is None or invoice.tenant_id != tenant.id:
        raise NotFoundError("Invoice not found")
    return invoice


@router.get("/payments", response_model=list[PaymentOut])
def my_payments(tenant: CurrentTenant, db: DbSession):
    return db.scalars(
        select(Payment).where(Payment.tenant_id == tenant.id).order_by(Payment.paid_on.desc())
    ).all()


@router.get("/vehicles", response_model=list[VehicleOut])
def my_vehicles(tenant: CurrentTenant):
    return [v for v in tenant.vehicles if v.is_active]
