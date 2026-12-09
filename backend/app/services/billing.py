from datetime import date, timedelta
from decimal import Decimal

from sqlalchemy import func, select, update
from sqlalchemy.orm import Session, selectinload

from app.core.config import settings
from app.core.exceptions import BusinessRuleError, ConflictError, NotFoundError
from app.models import Bed, ElectricityBill, Invoice, Payment, Room, SharedArea, Tenant, User
from app.models.property import shared_area_rooms
from app.models.enums import InvoiceStatus, TenantStatus
from app.schemas.billing import ElectricityBillCreate, PaymentCreate
from app.services.common import money, month_end
from app.services.property import room_occupant_count


# --------------------------------------------------------------------------- electricity
#
# Each physical meter is recorded once per month — either as a room meter or a shared-area meter.
#
# Room meter (room_id): total ÷ occupants in THAT room/hall only.
#   Room 2 with attached bathroom → one meter, split among room-2 tenants only.
#
# Shared bathroom meter (shared_area_id): total ÷ occupants in ALL linked rooms (one bedroom + hall).
#   Does not include room 2, room 3, or anyone not linked to that shared area.
#
# On a tenant's rent invoice, electricity_share adds:
#   • their room's per-tenant share (if a room bill exists for the usage month), plus
#   • per-tenant share from every shared-area bill whose linked rooms include their room.
# Room 1 tenant pays room-1 + shared bath; hall tenant pays hall + shared bath; room 2 pays room 2 only.
#
def last_reading(
    db: Session, room_id: int | None = None, before: date | None = None, *, shared_area_id: int | None = None
) -> ElectricityBill | None:
    if shared_area_id is not None:
        stmt = select(ElectricityBill).where(ElectricityBill.shared_area_id == shared_area_id)
    else:
        stmt = select(ElectricityBill).where(ElectricityBill.room_id == room_id)
    if before:
        stmt = stmt.where(ElectricityBill.billing_month < before)
    return db.scalar(stmt.order_by(ElectricityBill.billing_month.desc()).limit(1))


def shared_area_occupant_count(db: Session, shared_area_id: int) -> int:
    """Current tenants across all rooms linked to the shared area."""
    return (
        db.scalar(
            select(func.count(Tenant.id))
            .join(Bed, Bed.id == Tenant.bed_id)
            .join(shared_area_rooms, shared_area_rooms.c.room_id == Bed.room_id)
            .where(shared_area_rooms.c.shared_area_id == shared_area_id, Tenant.status != TenantStatus.VACATED)
        )
        or 0
    )


def create_electricity_bill(db: Session, data: ElectricityBillCreate) -> ElectricityBill:
    if data.shared_area_id is not None:
        meter = db.get(SharedArea, data.shared_area_id)
        if meter is None:
            raise NotFoundError("Shared area not found")
        meter_filter = ElectricityBill.shared_area_id == meter.id
        meter_name = "shared area"
    else:
        meter = db.get(Room, data.room_id)
        if meter is None:
            raise NotFoundError("Room not found")
        meter_filter = ElectricityBill.room_id == meter.id
        meter_name = "room"
    exists = db.scalar(select(ElectricityBill.id).where(meter_filter, ElectricityBill.billing_month == data.billing_month))
    if exists:
        raise ConflictError(f"An electricity bill already exists for this {meter_name} and month")

    previous = data.previous_reading
    if previous is None:
        last = last_reading(db, data.room_id, before=data.billing_month, shared_area_id=data.shared_area_id)
        previous = last.current_reading if last else 0
    previous = money(previous)
    current = money(data.current_reading)
    if current < previous:
        raise BusinessRuleError("Current reading cannot be less than the previous reading")

    rate = money(data.rate_per_unit if data.rate_per_unit is not None else meter.branch.electricity_rate)
    units = current - previous
    total = money(units * rate)
    if data.shared_area_id is not None:
        occupants = shared_area_occupant_count(db, meter.id)
    else:
        occupants = room_occupant_count(db, meter.id)
    per_tenant = money(total / occupants) if occupants else total

    bill = ElectricityBill(
        room_id=data.room_id if data.shared_area_id is None else None,
        shared_area_id=data.shared_area_id,
        branch_id=meter.branch_id,
        billing_month=data.billing_month,
        previous_reading=previous,
        current_reading=current,
        units_consumed=units,
        rate_per_unit=rate,
        total_amount=total,
        occupant_count=occupants,
        per_tenant_amount=per_tenant,
        notes=data.notes,
    )
    db.add(bill)
    return bill


# --------------------------------------------------------------------------- invoices
def rent_for_month(tenant: Tenant, billing_month: date) -> Decimal:
    """The tenant's monthly rent in full for any month they occupy.

    A check-in or check-out partway through the month does not reduce it.
    """
    start_of_month, end_of_month = billing_month, month_end(billing_month)
    start = max(tenant.check_in_date, start_of_month)
    end = min(tenant.check_out_date or end_of_month, end_of_month)
    if start > end:
        return money(0)
    return money(tenant.monthly_rent)


def previous_month(month: date) -> date:
    """The month before `month`, which is always the first of that month."""
    return (month.replace(day=1) - timedelta(days=1)).replace(day=1)


def electricity_share(db: Session, tenant: Tenant, billing_month: date):
    """Electricity collected with this month's rent: the previous month's meters.

    A reading recorded for November is added to the December rent invoice.
    """
    if tenant.bed is None:
        return money(0)
    usage_month = previous_month(billing_month)
    room_id = tenant.bed.room_id
    shared_area_ids = select(shared_area_rooms.c.shared_area_id).where(shared_area_rooms.c.room_id == room_id)
    shares = db.scalars(
        select(ElectricityBill.per_tenant_amount).where(
            ElectricityBill.billing_month == usage_month,
            (ElectricityBill.room_id == room_id) | ElectricityBill.shared_area_id.in_(shared_area_ids),
        )
    ).all()
    return money(sum((money(share) for share in shares), money(0)))


def parking_charges(tenant: Tenant):
    return money(sum((money(v.monthly_fee) for v in tenant.vehicles if v.is_active), money(0)))


def refresh_invoice_status(invoice: Invoice, today: date | None = None) -> None:
    if invoice.status == InvoiceStatus.CANCELLED:
        return
    today = today or date.today()
    total, paid = money(invoice.total_amount), money(invoice.paid_amount)
    if paid >= total:
        invoice.status = InvoiceStatus.PAID
    elif invoice.due_date < today:
        invoice.status = InvoiceStatus.OVERDUE
    elif paid > 0:
        invoice.status = InvoiceStatus.PARTIALLY_PAID
    else:
        invoice.status = InvoiceStatus.PENDING


def recalculate_total(invoice: Invoice) -> None:
    gross = (
        money(invoice.rent_amount)
        + money(invoice.electricity_amount)
        + money(invoice.parking_amount)
        + money(invoice.other_charges)
    )
    invoice.total_amount = max(gross - money(invoice.discount), money(0))
    refresh_invoice_status(invoice)


def default_due_date(billing_month: date, due_day: int | None = None) -> date:
    return billing_month.replace(day=due_day or settings.DEFAULT_RENT_DUE_DAY)


def build_invoice(
    db: Session,
    tenant: Tenant,
    billing_month: date,
    due_date: date | None = None,
    other_charges=0,
    discount=0,
    notes: str | None = None,
) -> Invoice:
    exists = db.scalar(
        select(Invoice.id).where(Invoice.tenant_id == tenant.id, Invoice.billing_month == billing_month)
    )
    if exists:
        raise ConflictError(f"Invoice already exists for {tenant.full_name} for {billing_month:%b %Y}")

    invoice = Invoice(
        invoice_number=f"INV-{billing_month:%Y%m}-{tenant.id:05d}",
        tenant_id=tenant.id,
        branch_id=tenant.branch_id,
        billing_month=billing_month,
        rent_amount=rent_for_month(tenant, billing_month),
        electricity_amount=electricity_share(db, tenant, billing_month),
        parking_amount=parking_charges(tenant),
        other_charges=money(other_charges),
        discount=money(discount),
        paid_amount=money(0),
        due_date=due_date or default_due_date(billing_month),
        notes=notes,
        status=InvoiceStatus.PENDING,
    )
    recalculate_total(invoice)
    db.add(invoice)
    return invoice


def refresh_invoice_charges(db: Session, invoice: Invoice) -> Invoice:
    """Recompute rent, electricity and parking, e.g. after a meter reading is recorded."""
    if invoice.status == InvoiceStatus.CANCELLED:
        raise BusinessRuleError("Cannot recalculate a cancelled invoice")
    tenant = invoice.tenant
    invoice.rent_amount = rent_for_month(tenant, invoice.billing_month)
    invoice.electricity_amount = electricity_share(db, tenant, invoice.billing_month)
    invoice.parking_amount = parking_charges(tenant)
    recalculate_total(invoice)
    return invoice


def generate_invoices(
    db: Session, branch_id: int, billing_month: date, due_day: int | None = None
) -> tuple[list[Invoice], list[Invoice], int]:
    """Create the month's invoices, or refresh the ones that already exist.

    One invoice per tenant per month. Running this again updates rent, the previous
    month's electricity and parking on that same invoice. Payments already recorded stay.
    """
    period_end = month_end(billing_month)
    tenants = db.scalars(
        select(Tenant)
        .options(selectinload(Tenant.vehicles), selectinload(Tenant.user), selectinload(Tenant.bed))
        .where(
            Tenant.branch_id == branch_id,
            Tenant.check_in_date <= period_end,
            (Tenant.check_out_date.is_(None)) | (Tenant.check_out_date >= billing_month),
        )
    ).all()
    existing = {
        invoice.tenant_id: invoice
        for invoice in db.scalars(
            select(Invoice).where(Invoice.branch_id == branch_id, Invoice.billing_month == billing_month)
        ).all()
    }

    created: list[Invoice] = []
    updated: list[Invoice] = []
    skipped = 0
    due_date = default_due_date(billing_month, due_day)
    for tenant in tenants:
        if tenant.status == TenantStatus.VACATED and tenant.check_out_date is None:
            skipped += 1
            continue
        invoice = existing.get(tenant.id)
        if invoice is None:
            created.append(build_invoice(db, tenant, billing_month, due_date=due_date))
        elif invoice.status == InvoiceStatus.CANCELLED:
            skipped += 1
        else:
            invoice.tenant = tenant
            refresh_invoice_charges(db, invoice)
            updated.append(invoice)
    return created, updated, skipped


def record_payment(db: Session, invoice: Invoice, data: PaymentCreate, recorded_by: User) -> Payment:
    if invoice.status == InvoiceStatus.CANCELLED:
        raise BusinessRuleError("Cannot record a payment against a cancelled invoice")
    amount = money(data.amount)
    if amount > invoice.balance:
        raise BusinessRuleError(f"Payment exceeds the outstanding balance of {invoice.balance:.2f}")

    payment = Payment(
        invoice=invoice,
        tenant_id=invoice.tenant_id,
        branch_id=invoice.branch_id,
        amount=amount,
        method=data.method,
        reference=data.reference,
        paid_on=data.paid_on or date.today(),
        recorded_by_id=recorded_by.id,
        notes=data.notes,
    )
    invoice.paid_amount = money(invoice.paid_amount) + amount
    refresh_invoice_status(invoice)
    db.add(payment)
    return payment


def mark_overdue_invoices(db: Session) -> None:
    db.execute(
        update(Invoice)
        .where(
            Invoice.due_date < date.today(),
            Invoice.status.in_([InvoiceStatus.PENDING, InvoiceStatus.PARTIALLY_PAID]),
        )
        .values(status=InvoiceStatus.OVERDUE)
    )
    db.commit()
