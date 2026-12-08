from datetime import date

from sqlalchemy import Select, func, select
from sqlalchemy.orm import Session, selectinload

from app.models import (
    Bed,
    Branch,
    Complaint,
    ElectricityBill,
    Invoice,
    Payment,
    Room,
    SharedArea,
    Tenant,
    User,
    Vehicle,
)
from app.models.enums import BedStatus, ComplaintStatus, InvoiceStatus, TenantStatus
from app.schemas.engagement import ComplaintOut
from app.services.common import add_months, money, month_end, month_start

OPEN_COMPLAINT_STATES = [ComplaintStatus.OPEN, ComplaintStatus.IN_PROGRESS]


def _scoped(stmt: Select, column, branch_ids: list[int] | None) -> Select:
    return stmt if branch_ids is None else stmt.where(column.in_(branch_ids))


def _sum(db: Session, stmt: Select) -> float:
    return float(money(db.scalar(stmt) or 0))


def admin_dashboard(db: Session, branch_ids: list[int] | None) -> dict:
    today = date.today()
    current = month_start(today)

    branches = db.scalar(_scoped(select(func.count(Branch.id)), Branch.id, branch_ids)) or 0
    rooms = db.scalar(_scoped(select(func.count(Room.id)), Room.branch_id, branch_ids)) or 0

    bed_counts = {s: 0 for s in BedStatus}
    for status, count in db.execute(
        _scoped(
            select(Bed.status, func.count(Bed.id)).join(Room, Room.id == Bed.room_id).group_by(Bed.status),
            Room.branch_id,
            branch_ids,
        )
    ):
        bed_counts[status] = count
    total_beds = sum(bed_counts.values())
    occupied = bed_counts[BedStatus.OCCUPIED]

    tenant_counts = {s: 0 for s in TenantStatus}
    for status, count in db.execute(
        _scoped(select(Tenant.status, func.count(Tenant.id)).group_by(Tenant.status), Tenant.branch_id, branch_ids)
    ):
        tenant_counts[status] = count

    new_tenants = db.scalar(
        _scoped(select(func.count(Tenant.id)).where(Tenant.check_in_date >= current), Tenant.branch_id, branch_ids)
    ) or 0
    vehicles = db.scalar(
        _scoped(select(func.count(Vehicle.id)).where(Vehicle.is_active.is_(True)), Vehicle.branch_id, branch_ids)
    ) or 0

    billed_this_month = _sum(
        db,
        _scoped(
            select(func.sum(Invoice.total_amount)).where(
                Invoice.billing_month == current, Invoice.status != InvoiceStatus.CANCELLED
            ),
            Invoice.branch_id,
            branch_ids,
        ),
    )
    collected_this_month = _sum(
        db,
        _scoped(
            select(func.sum(Payment.amount)).where(Payment.paid_on >= current, Payment.paid_on <= month_end(current)),
            Payment.branch_id,
            branch_ids,
        ),
    )
    outstanding = _sum(
        db,
        _scoped(
            select(func.sum(Invoice.total_amount - Invoice.paid_amount)).where(
                Invoice.status.in_([InvoiceStatus.PENDING, InvoiceStatus.PARTIALLY_PAID, InvoiceStatus.OVERDUE])
            ),
            Invoice.branch_id,
            branch_ids,
        ),
    )
    overdue = db.scalar(
        _scoped(
            select(func.count(Invoice.id)).where(Invoice.status == InvoiceStatus.OVERDUE),
            Invoice.branch_id,
            branch_ids,
        )
    ) or 0

    trend = []
    for offset in range(-5, 1):
        month = add_months(current, offset)
        billed = _sum(
            db,
            _scoped(
                select(func.sum(Invoice.total_amount)).where(
                    Invoice.billing_month == month, Invoice.status != InvoiceStatus.CANCELLED
                ),
                Invoice.branch_id,
                branch_ids,
            ),
        )
        collected = _sum(
            db,
            _scoped(
                select(func.sum(Payment.amount)).where(Payment.paid_on >= month, Payment.paid_on <= month_end(month)),
                Payment.branch_id,
                branch_ids,
            ),
        )
        trend.append({"month": month.strftime("%b %Y"), "billed": billed, "collected": collected})

    branch_rows = []
    branch_stmt = _scoped(select(Branch).order_by(Branch.name), Branch.id, branch_ids)
    for branch in db.scalars(branch_stmt):
        counts = dict(
            db.execute(
                select(Bed.status, func.count(Bed.id))
                .join(Room, Room.id == Bed.room_id)
                .where(Room.branch_id == branch.id)
                .group_by(Bed.status)
            ).all()
        )
        total = sum(counts.values())
        occ = counts.get(BedStatus.OCCUPIED, 0)
        branch_rows.append(
            {
                "branch_id": branch.id,
                "branch_name": branch.name,
                "total_beds": total,
                "occupied_beds": occ,
                "occupancy_rate": round(occ * 100 / total, 1) if total else 0.0,
            }
        )

    by_status = db.execute(
        _scoped(
            select(Complaint.status, func.count(Complaint.id)).group_by(Complaint.status),
            Complaint.branch_id,
            branch_ids,
        )
    ).all()
    by_category = db.execute(
        _scoped(
            select(Complaint.category, func.count(Complaint.id))
            .where(Complaint.status.in_(OPEN_COMPLAINT_STATES))
            .group_by(Complaint.category),
            Complaint.branch_id,
            branch_ids,
        )
    ).all()
    recent = db.scalars(
        _scoped(
            select(Complaint)
            .options(selectinload(Complaint.tenant).selectinload(Tenant.user), selectinload(Complaint.branch))
            .where(Complaint.status.in_(OPEN_COMPLAINT_STATES))
            .order_by(Complaint.created_at.desc())
            .limit(5),
            Complaint.branch_id,
            branch_ids,
        )
    ).all()

    return {
        "total_branches": branches,
        "total_rooms": rooms,
        "total_beds": total_beds,
        "occupied_beds": occupied,
        "available_beds": bed_counts[BedStatus.AVAILABLE],
        "maintenance_beds": bed_counts[BedStatus.MAINTENANCE],
        "occupancy_rate": round(occupied * 100 / total_beds, 1) if total_beds else 0.0,
        "active_tenants": tenant_counts[TenantStatus.ACTIVE] + tenant_counts[TenantStatus.NOTICE_PERIOD],
        "tenants_on_notice": tenant_counts[TenantStatus.NOTICE_PERIOD],
        "new_tenants_this_month": new_tenants,
        "total_vehicles": vehicles,
        "current_month": current,
        "billed_this_month": billed_this_month,
        "collected_this_month": collected_this_month,
        "outstanding_dues": outstanding,
        "overdue_invoices": overdue,
        "open_complaints": sum(c for s, c in by_status if s in OPEN_COMPLAINT_STATES),
        "revenue_trend": trend,
        "branch_occupancy": branch_rows,
        "complaints_by_status": [{"label": s.value, "count": c} for s, c in by_status],
        "complaints_by_category": [{"label": s.value, "count": c} for s, c in by_category],
        "recent_complaints": [ComplaintOut.model_validate(c) for c in recent],
    }


# --------------------------------------------------------------------------- reports
def occupancy_report(db: Session, branch_ids: list[int] | None) -> dict:
    rows = []
    for branch in db.scalars(_scoped(select(Branch).order_by(Branch.name), Branch.id, branch_ids)):
        counts = dict(
            db.execute(
                select(Bed.status, func.count(Bed.id))
                .join(Room, Room.id == Bed.room_id)
                .where(Room.branch_id == branch.id)
                .group_by(Bed.status)
            ).all()
        )
        total = sum(counts.values())
        occ = counts.get(BedStatus.OCCUPIED, 0)
        room_count = db.scalar(select(func.count(Room.id)).where(Room.branch_id == branch.id)) or 0
        rows.append(
            {
                "branch": branch.name,
                "city": branch.city,
                "rooms": room_count,
                "total_beds": total,
                "occupied": occ,
                "available": counts.get(BedStatus.AVAILABLE, 0),
                "maintenance": counts.get(BedStatus.MAINTENANCE, 0),
                "occupancy_rate": round(occ * 100 / total, 1) if total else 0.0,
            }
        )
    total_beds = sum(r["total_beds"] for r in rows)
    occupied = sum(r["occupied"] for r in rows)
    return {
        "title": "Occupancy Report",
        "columns": ["branch", "city", "rooms", "total_beds", "occupied", "available", "maintenance", "occupancy_rate"],
        "rows": rows,
        "summary": {
            "total_beds": total_beds,
            "occupied": occupied,
            "occupancy_rate": round(occupied * 100 / total_beds, 1) if total_beds else 0.0,
        },
    }


def collection_report(db: Session, branch_ids: list[int] | None, month: date) -> dict:
    rows = []
    for branch in db.scalars(_scoped(select(Branch).order_by(Branch.name), Branch.id, branch_ids)):
        invoices = db.scalars(
            select(Invoice).where(
                Invoice.branch_id == branch.id,
                Invoice.billing_month == month,
                Invoice.status != InvoiceStatus.CANCELLED,
            )
        ).all()
        billed = sum((money(i.total_amount) for i in invoices), money(0))
        collected = sum((money(i.paid_amount) for i in invoices), money(0))
        rows.append(
            {
                "branch": branch.name,
                "invoices": len(invoices),
                "rent": float(sum((money(i.rent_amount) for i in invoices), money(0))),
                "electricity": float(sum((money(i.electricity_amount) for i in invoices), money(0))),
                "parking": float(sum((money(i.parking_amount) for i in invoices), money(0))),
                "billed": float(billed),
                "collected": float(collected),
                "outstanding": float(billed - collected),
                "collection_rate": round(float(collected * 100 / billed), 1) if billed else 0.0,
            }
        )
    by_method = db.execute(
        _scoped(
            select(Payment.method, func.sum(Payment.amount))
            .where(Payment.paid_on >= month, Payment.paid_on <= month_end(month))
            .group_by(Payment.method),
            Payment.branch_id,
            branch_ids,
        )
    ).all()
    billed_total = sum(r["billed"] for r in rows)
    collected_total = sum(r["collected"] for r in rows)
    return {
        "title": f"Rent Collection Report - {month:%B %Y}",
        "columns": [
            "branch", "invoices", "rent", "electricity", "parking", "billed", "collected", "outstanding",
            "collection_rate",
        ],
        "rows": rows,
        "summary": {
            "billed": round(billed_total, 2),
            "collected": round(collected_total, 2),
            "outstanding": round(billed_total - collected_total, 2),
            "payments_by_method": {m.value: float(money(a)) for m, a in by_method},
        },
    }


def dues_report(db: Session, branch_ids: list[int] | None) -> dict:
    today = date.today()
    invoices = db.scalars(
        _scoped(
            select(Invoice)
            .options(selectinload(Invoice.tenant).selectinload(Tenant.user), selectinload(Invoice.branch))
            .where(Invoice.status.in_([InvoiceStatus.PENDING, InvoiceStatus.PARTIALLY_PAID, InvoiceStatus.OVERDUE]))
            .order_by(Invoice.due_date),
            Invoice.branch_id,
            branch_ids,
        )
    ).all()
    rows = [
        {
            "invoice": i.invoice_number,
            "tenant": i.tenant_name,
            "phone": i.tenant.phone,
            "branch": i.branch_name,
            "room": i.room_number,
            "month": i.billing_month.strftime("%b %Y"),
            "total": float(i.total_amount),
            "paid": float(i.paid_amount),
            "balance": float(i.balance),
            "due_date": i.due_date.isoformat(),
            "days_overdue": max((today - i.due_date).days, 0),
        }
        for i in invoices
    ]
    return {
        "title": "Outstanding Dues Report",
        "columns": ["invoice", "tenant", "phone", "branch", "room", "month", "total", "paid", "balance", "due_date",
                    "days_overdue"],
        "rows": rows,
        "summary": {"invoices": len(rows), "total_outstanding": round(sum(r["balance"] for r in rows), 2)},
    }


def electricity_report(db: Session, branch_ids: list[int] | None, month: date) -> dict:
    bills = db.scalars(
        _scoped(
            select(ElectricityBill)
            .options(
                selectinload(ElectricityBill.room),
                selectinload(ElectricityBill.branch),
                selectinload(ElectricityBill.shared_area).selectinload(SharedArea.rooms),
            )
            .where(ElectricityBill.billing_month == month)
            .order_by(ElectricityBill.branch_id, ElectricityBill.room_id, ElectricityBill.shared_area_id),
            ElectricityBill.branch_id,
            branch_ids,
        )
    ).all()
    rows = [
        {
            "branch": b.branch_name,
            "room": b.room_number or b.meter_label,
            "previous_reading": float(b.previous_reading),
            "current_reading": float(b.current_reading),
            "units": float(b.units_consumed),
            "rate": float(b.rate_per_unit),
            "total": float(b.total_amount),
            "occupants": b.occupant_count,
            "per_tenant": float(b.per_tenant_amount),
        }
        for b in bills
    ]
    return {
        "title": f"Electricity Report - {month:%B %Y}",
        "columns": ["branch", "room", "previous_reading", "current_reading", "units", "rate", "total", "occupants",
                    "per_tenant"],
        "rows": rows,
        "summary": {
            "rooms_billed": len(rows),
            "total_units": round(sum(r["units"] for r in rows), 2),
            "total_amount": round(sum(r["total"] for r in rows), 2),
        },
    }


def tenant_report(db: Session, branch_ids: list[int] | None, status: TenantStatus | None) -> dict:
    stmt = _scoped(
        select(Tenant)
        .join(User, User.id == Tenant.user_id)
        .options(selectinload(Tenant.user), selectinload(Tenant.branch), selectinload(Tenant.bed).selectinload(Bed.room))
        .order_by(Tenant.branch_id, User.full_name),
        Tenant.branch_id,
        branch_ids,
    )
    if status:
        stmt = stmt.where(Tenant.status == status)
    rows = [
        {
            "name": t.full_name,
            "phone": t.phone,
            "email": t.email,
            "branch": t.branch_name,
            "room": t.room_number,
            "bed": t.bed_label,
            "check_in": t.check_in_date.isoformat(),
            "check_out": t.check_out_date.isoformat() if t.check_out_date else None,
            "monthly_rent": float(t.monthly_rent),
            "deposit": float(t.security_deposit),
            "status": t.status.value,
        }
        for t in db.scalars(stmt)
    ]
    return {
        "title": "Tenant Register",
        "columns": ["name", "phone", "email", "branch", "room", "bed", "check_in", "check_out", "monthly_rent",
                    "deposit", "status"],
        "rows": rows,
        "summary": {"tenants": len(rows), "monthly_rent_roll": round(sum(r["monthly_rent"] for r in rows), 2)},
    }
