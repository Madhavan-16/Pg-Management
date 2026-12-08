from typing import Annotated

from fastapi import APIRouter, Depends, status
from sqlalchemy import select
from sqlalchemy.orm import selectinload

from app.api.deps import DbSession, ensure_branch_access, require_permissions, scope_to_branches
from app.core.permissions import Permission
from app.models import ElectricityBill, Room, SharedArea, User
from app.schemas.billing import ElectricityBillCreate, ElectricityBillOut, LastReadingOut
from app.schemas.common import Message, MonthDate
from app.services import billing as billing_service
from app.services.common import get_or_404

router = APIRouter(prefix="/electricity", tags=["Electricity"])
Reader = Annotated[User, Depends(require_permissions(Permission.BILLING_READ))]
Writer = Annotated[User, Depends(require_permissions(Permission.ELECTRICITY_WRITE))]


@router.get("", response_model=list[ElectricityBillOut])
def list_bills(
    db: DbSession,
    user: Reader,
    branch_id: int | None = None,
    room_id: int | None = None,
    shared_area_id: int | None = None,
    month: MonthDate | None = None,
):
    stmt = (
        select(ElectricityBill)
        .options(
            selectinload(ElectricityBill.room),
            selectinload(ElectricityBill.branch),
            selectinload(ElectricityBill.shared_area).selectinload(SharedArea.rooms),
        )
        .order_by(ElectricityBill.billing_month.desc(), ElectricityBill.room_id, ElectricityBill.shared_area_id)
    )
    stmt = scope_to_branches(stmt, ElectricityBill.branch_id, user)
    if branch_id:
        stmt = stmt.where(ElectricityBill.branch_id == branch_id)
    if room_id:
        stmt = stmt.where(ElectricityBill.room_id == room_id)
    if shared_area_id:
        stmt = stmt.where(ElectricityBill.shared_area_id == shared_area_id)
    if month:
        stmt = stmt.where(ElectricityBill.billing_month == month)
    return db.scalars(stmt.limit(500)).all()


@router.get("/rooms/{room_id}/last-reading", response_model=LastReadingOut)
def get_last_reading(room_id: int, db: DbSession, user: Reader):
    room = get_or_404(db, Room, room_id)
    ensure_branch_access(user, room.branch_id)
    last = billing_service.last_reading(db, room_id)
    return LastReadingOut(
        room_id=room_id,
        last_reading=float(last.current_reading) if last else 0.0,
        last_billing_month=last.billing_month if last else None,
        rate_per_unit=float(room.branch.electricity_rate),
    )


@router.get("/shared-areas/{area_id}/last-reading", response_model=LastReadingOut)
def get_shared_area_last_reading(area_id: int, db: DbSession, user: Reader):
    area = get_or_404(db, SharedArea, area_id, "Shared area")
    ensure_branch_access(user, area.branch_id)
    last = billing_service.last_reading(db, shared_area_id=area_id)
    return LastReadingOut(
        shared_area_id=area_id,
        last_reading=float(last.current_reading) if last else 0.0,
        last_billing_month=last.billing_month if last else None,
        rate_per_unit=float(area.branch.electricity_rate),
    )


@router.post("", response_model=ElectricityBillOut, status_code=status.HTTP_201_CREATED)
def create_bill(data: ElectricityBillCreate, db: DbSession, user: Writer):
    if data.shared_area_id is not None:
        meter = get_or_404(db, SharedArea, data.shared_area_id, "Shared area")
    else:
        meter = get_or_404(db, Room, data.room_id)
    ensure_branch_access(user, meter.branch_id)
    bill = billing_service.create_electricity_bill(db, data)
    db.commit()
    db.refresh(bill)
    return bill


@router.delete("/{bill_id}", response_model=Message)
def delete_bill(bill_id: int, db: DbSession, user: Writer):
    bill = get_or_404(db, ElectricityBill, bill_id, "Electricity bill")
    ensure_branch_access(user, bill.branch_id)
    db.delete(bill)
    db.commit()
    return Message(message="Electricity bill deleted")
