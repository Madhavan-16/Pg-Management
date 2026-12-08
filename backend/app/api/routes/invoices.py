from datetime import date
from typing import Annotated

from fastapi import APIRouter, BackgroundTasks, Depends, Query, status
from sqlalchemy import or_, select
from sqlalchemy.orm import selectinload

from app.api.deps import DbSession, ensure_branch_access, require_permissions, scope_to_branches
from app.api.pagination import PageParams, page_params, paginate
from app.core.exceptions import BusinessRuleError
from app.core.permissions import Permission
from app.models import Branch, Invoice, Payment, Tenant, User
from app.models.enums import InvoiceStatus
from app.schemas.billing import (
    InvoiceCreate,
    InvoiceDetail,
    InvoiceGenerateRequest,
    InvoiceGenerateResult,
    InvoiceOut,
    InvoiceUpdate,
    PaymentCreate,
    PaymentOut,
)
from app.schemas.common import MonthDate, Page
from app.services import billing as billing_service
from app.services.common import get_or_404, money
from app.services.notifications import notify_users, send_push_notifications

router = APIRouter(tags=["Rent & Payments"])
Reader = Annotated[User, Depends(require_permissions(Permission.BILLING_READ))]
Writer = Annotated[User, Depends(require_permissions(Permission.BILLING_WRITE))]


def _load_invoice(db, invoice_id: int, user: User) -> Invoice:
    invoice = get_or_404(db, Invoice, invoice_id)
    ensure_branch_access(user, invoice.branch_id)
    return invoice


def _invoice_options():
    return (
        selectinload(Invoice.tenant).selectinload(Tenant.user),
        selectinload(Invoice.tenant).selectinload(Tenant.bed),
        selectinload(Invoice.branch),
    )


@router.get("/invoices", response_model=Page[InvoiceOut])
def list_invoices(
    db: DbSession,
    user: Reader,
    params: Annotated[PageParams, Depends(page_params)],
    branch_id: int | None = None,
    tenant_id: int | None = None,
    month: MonthDate | None = None,
    status_filter: Annotated[InvoiceStatus | None, Query(alias="status")] = None,
    search: Annotated[str | None, Query(max_length=100)] = None,
):
    billing_service.mark_overdue_invoices(db)
    stmt = (
        select(Invoice)
        .join(Tenant, Tenant.id == Invoice.tenant_id)
        .join(User, User.id == Tenant.user_id)
        .options(*_invoice_options())
        .order_by(Invoice.billing_month.desc(), Invoice.id.desc())
    )
    stmt = scope_to_branches(stmt, Invoice.branch_id, user)
    if branch_id:
        stmt = stmt.where(Invoice.branch_id == branch_id)
    if tenant_id:
        stmt = stmt.where(Invoice.tenant_id == tenant_id)
    if month:
        stmt = stmt.where(Invoice.billing_month == month)
    if status_filter:
        stmt = stmt.where(Invoice.status == status_filter)
    if search:
        like = f"%{search}%"
        stmt = stmt.where(or_(Invoice.invoice_number.ilike(like), User.full_name.ilike(like)))
    return paginate(db, stmt, params, InvoiceOut)


@router.post("/invoices/generate", response_model=InvoiceGenerateResult, summary="Generate monthly invoices for a branch")
def generate_invoices(data: InvoiceGenerateRequest, db: DbSession, user: Writer, background: BackgroundTasks):
    get_or_404(db, Branch, data.branch_id)
    ensure_branch_access(user, data.branch_id)
    created, updated, skipped = billing_service.generate_invoices(db, data.branch_id, data.billing_month, data.due_day)
    db.flush()
    messages = []
    for invoice in created:
        messages += notify_users(
            db,
            [invoice.tenant.user],
            "Rent invoice generated",
            f"Your invoice for {invoice.billing_month:%B %Y} of ₹{invoice.total_amount:.2f} is due on "
            f"{invoice.due_date:%d %b %Y}.",
            "invoice",
            {"invoice_id": invoice.id},
        )
    db.commit()
    background.add_task(send_push_notifications, messages)
    return InvoiceGenerateResult(
        created=len(created), updated=len(updated), skipped=skipped, invoice_ids=[i.id for i in created]
    )


@router.post("/invoices", response_model=InvoiceDetail, status_code=status.HTTP_201_CREATED)
def create_invoice(data: InvoiceCreate, db: DbSession, user: Writer):
    tenant = get_or_404(db, Tenant, data.tenant_id)
    ensure_branch_access(user, tenant.branch_id)
    invoice = billing_service.build_invoice(
        db,
        tenant,
        data.billing_month,
        due_date=data.due_date,
        other_charges=data.other_charges,
        discount=data.discount,
        notes=data.notes,
    )
    db.commit()
    db.refresh(invoice)
    return invoice


@router.get("/invoices/{invoice_id}", response_model=InvoiceDetail)
def get_invoice(invoice_id: int, db: DbSession, user: Reader):
    return _load_invoice(db, invoice_id, user)


@router.patch("/invoices/{invoice_id}", response_model=InvoiceDetail)
def update_invoice(invoice_id: int, data: InvoiceUpdate, db: DbSession, user: Writer):
    invoice = _load_invoice(db, invoice_id, user)
    if invoice.status == InvoiceStatus.CANCELLED:
        raise BusinessRuleError("Cancelled invoices cannot be modified")
    changes = data.model_dump(exclude_unset=True)
    if changes.pop("cancel", False):
        if money(invoice.paid_amount) > 0:
            raise BusinessRuleError("Cannot cancel an invoice that has payments")
        invoice.status = InvoiceStatus.CANCELLED
    for field in ("other_charges", "discount"):
        if changes.get(field) is not None:
            setattr(invoice, field, money(changes.pop(field)))
    for field, value in changes.items():
        setattr(invoice, field, value)
    if invoice.status != InvoiceStatus.CANCELLED:
        billing_service.recalculate_total(invoice)
        if money(invoice.paid_amount) > money(invoice.total_amount):
            raise BusinessRuleError("Invoice total cannot be lower than the amount already paid")
    db.commit()
    db.refresh(invoice)
    return invoice


@router.post("/invoices/{invoice_id}/refresh-charges", response_model=InvoiceDetail,
             summary="Recalculate rent, electricity and parking charges")
def refresh_charges(invoice_id: int, db: DbSession, user: Writer):
    invoice = _load_invoice(db, invoice_id, user)
    billing_service.refresh_invoice_charges(db, invoice)
    if money(invoice.paid_amount) > money(invoice.total_amount):
        raise BusinessRuleError("Recalculated total is lower than the amount already paid")
    db.commit()
    db.refresh(invoice)
    return invoice


@router.post("/invoices/{invoice_id}/payments", response_model=PaymentOut, status_code=status.HTTP_201_CREATED)
def record_payment(
    invoice_id: int, data: PaymentCreate, db: DbSession, user: Writer, background: BackgroundTasks
):
    invoice = _load_invoice(db, invoice_id, user)
    payment = billing_service.record_payment(db, invoice, data, user)
    messages = notify_users(
        db,
        [invoice.tenant.user],
        "Payment received",
        f"We received ₹{payment.amount:.2f} for invoice {invoice.invoice_number}. "
        f"Balance: ₹{invoice.balance:.2f}.",
        "payment",
        {"invoice_id": invoice.id},
    )
    db.commit()
    db.refresh(payment)
    background.add_task(send_push_notifications, messages)
    return payment


@router.get("/payments", response_model=Page[PaymentOut])
def list_payments(
    db: DbSession,
    user: Reader,
    params: Annotated[PageParams, Depends(page_params)],
    branch_id: int | None = None,
    tenant_id: int | None = None,
    date_from: date | None = None,
    date_to: date | None = None,
):
    stmt = (
        select(Payment)
        .options(selectinload(Payment.invoice), selectinload(Payment.tenant).selectinload(Tenant.user))
        .order_by(Payment.paid_on.desc(), Payment.id.desc())
    )
    stmt = scope_to_branches(stmt, Payment.branch_id, user)
    if branch_id:
        stmt = stmt.where(Payment.branch_id == branch_id)
    if tenant_id:
        stmt = stmt.where(Payment.tenant_id == tenant_id)
    if date_from:
        stmt = stmt.where(Payment.paid_on >= date_from)
    if date_to:
        stmt = stmt.where(Payment.paid_on <= date_to)
    return paginate(db, stmt, params, PaymentOut)
