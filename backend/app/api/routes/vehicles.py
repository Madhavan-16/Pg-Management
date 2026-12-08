from typing import Annotated

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy import func, or_, select
from sqlalchemy.orm import selectinload

from app.api.deps import DbSession, ensure_branch_access, require_permissions, scope_to_branches
from app.api.pagination import PageParams, page_params, paginate
from app.core.exceptions import BusinessRuleError, ConflictError
from app.core.permissions import Permission
from app.models import Tenant, User, Vehicle
from app.models.enums import TenantStatus, VehicleType
from app.schemas.common import Message, Page
from app.schemas.tenant import VehicleCreate, VehicleOut, VehicleUpdate
from app.services.common import get_or_404, money

router = APIRouter(prefix="/vehicles", tags=["Parking & Vehicles"])
Reader = Annotated[User, Depends(require_permissions(Permission.VEHICLE_READ))]
Writer = Annotated[User, Depends(require_permissions(Permission.VEHICLE_WRITE))]


def _default_fee(tenant: Tenant, vehicle_type: VehicleType):
    if vehicle_type == VehicleType.FOUR_WHEELER:
        return tenant.branch.parking_fee_four_wheeler
    if vehicle_type == VehicleType.TWO_WHEELER:
        return tenant.branch.parking_fee_two_wheeler
    return 0


def _validate_slot(db, branch_id: int, slot: str | None, exclude_id: int | None = None):
    if not slot:
        return
    stmt = select(Vehicle.id).where(
        Vehicle.branch_id == branch_id, func.upper(Vehicle.parking_slot) == slot.upper(), Vehicle.is_active.is_(True)
    )
    if exclude_id:
        stmt = stmt.where(Vehicle.id != exclude_id)
    if db.scalar(stmt):
        raise ConflictError(f"Parking slot {slot} is already assigned")


def _validate_registration(db, registration: str, exclude_id: int | None = None):
    stmt = select(Vehicle.id).where(Vehicle.registration_number == registration)
    if exclude_id:
        stmt = stmt.where(Vehicle.id != exclude_id)
    if db.scalar(stmt):
        raise ConflictError("A vehicle with this registration number already exists")


@router.get("", response_model=Page[VehicleOut])
def list_vehicles(
    db: DbSession,
    user: Reader,
    params: Annotated[PageParams, Depends(page_params)],
    branch_id: int | None = None,
    vehicle_type: VehicleType | None = None,
    is_active: bool | None = True,
    search: Annotated[str | None, Query(max_length=100)] = None,
):
    stmt = (
        select(Vehicle)
        .join(Tenant, Tenant.id == Vehicle.tenant_id)
        .join(User, User.id == Tenant.user_id)
        .options(selectinload(Vehicle.tenant).selectinload(Tenant.user), selectinload(Vehicle.branch))
        .order_by(Vehicle.created_at.desc())
    )
    stmt = scope_to_branches(stmt, Vehicle.branch_id, user)
    if branch_id:
        stmt = stmt.where(Vehicle.branch_id == branch_id)
    if vehicle_type:
        stmt = stmt.where(Vehicle.vehicle_type == vehicle_type)
    if is_active is not None:
        stmt = stmt.where(Vehicle.is_active.is_(is_active))
    if search:
        like = f"%{search}%"
        stmt = stmt.where(
            or_(Vehicle.registration_number.ilike(like), Vehicle.parking_slot.ilike(like), User.full_name.ilike(like))
        )
    return paginate(db, stmt, params, VehicleOut)


@router.post("", response_model=VehicleOut, status_code=status.HTTP_201_CREATED)
def create_vehicle(data: VehicleCreate, db: DbSession, user: Writer):
    tenant = get_or_404(db, Tenant, data.tenant_id)
    ensure_branch_access(user, tenant.branch_id)
    if tenant.status == TenantStatus.VACATED:
        raise BusinessRuleError("Cannot register a vehicle for a vacated tenant")
    _validate_registration(db, data.registration_number)
    _validate_slot(db, tenant.branch_id, data.parking_slot)
    fee = data.monthly_fee if data.monthly_fee is not None else _default_fee(tenant, data.vehicle_type)
    vehicle = Vehicle(
        **data.model_dump(exclude={"monthly_fee"}),
        branch_id=tenant.branch_id,
        monthly_fee=money(fee),
    )
    db.add(vehicle)
    db.commit()
    db.refresh(vehicle)
    return vehicle


@router.patch("/{vehicle_id}", response_model=VehicleOut)
def update_vehicle(vehicle_id: int, data: VehicleUpdate, db: DbSession, user: Writer):
    vehicle = get_or_404(db, Vehicle, vehicle_id)
    ensure_branch_access(user, vehicle.branch_id)
    changes = data.model_dump(exclude_unset=True)
    if changes.get("registration_number"):
        _validate_registration(db, changes["registration_number"], vehicle.id)
    if "parking_slot" in changes:
        _validate_slot(db, vehicle.branch_id, changes["parking_slot"], vehicle.id)
    if changes.get("monthly_fee") is not None:
        changes["monthly_fee"] = money(changes["monthly_fee"])
    for field, value in changes.items():
        setattr(vehicle, field, value)
    db.commit()
    db.refresh(vehicle)
    return vehicle


@router.delete("/{vehicle_id}", response_model=Message)
def delete_vehicle(vehicle_id: int, db: DbSession, user: Writer):
    vehicle = get_or_404(db, Vehicle, vehicle_id)
    ensure_branch_access(user, vehicle.branch_id)
    db.delete(vehicle)
    db.commit()
    return Message(message="Vehicle removed")
