from datetime import date

from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.core.exceptions import BusinessRuleError, ConflictError, NotFoundError
from app.core.security import hash_password
from app.models import Bed, Tenant, User
from app.models.enums import BedStatus, TenantStatus, UserRole
from app.schemas.tenant import TenantCreate, TenantTransfer, TenantVacate
from app.services.common import money


def _get_available_bed(db: Session, bed_id: int, branch_id: int) -> Bed:
    bed = db.get(Bed, bed_id)
    if bed is None:
        raise NotFoundError("Bed not found")
    if bed.room.branch_id != branch_id:
        raise BusinessRuleError("Bed does not belong to the selected branch")
    if bed.status != BedStatus.AVAILABLE:
        raise BusinessRuleError(f"Bed {bed.room.room_number}-{bed.bed_label} is not available")
    return bed


def create_tenant_profile(
    db: Session,
    user: User,
    *,
    branch_id: int,
    check_in_date: date,
    bed_id: int | None = None,
    monthly_rent=None,
    security_deposit=0,
    **profile,
) -> Tenant:
    bed = _get_available_bed(db, bed_id, branch_id) if bed_id else None
    if monthly_rent is None:
        if bed is None:
            raise BusinessRuleError("monthly_rent is required when no bed is allocated")
        monthly_rent = bed.room.rent_per_bed
    tenant = Tenant(
        **profile,
        user=user,
        branch_id=branch_id,
        check_in_date=check_in_date,
        bed=bed,
        monthly_rent=money(monthly_rent),
        security_deposit=money(security_deposit),
        status=TenantStatus.ACTIVE,
    )
    if bed:
        bed.status = BedStatus.OCCUPIED
    db.add(tenant)
    return tenant


def onboard_tenant(db: Session, data: TenantCreate) -> Tenant:
    duplicate = db.scalar(
        select(User).where(or_(User.email == data.email.lower(), User.phone == data.phone))
    )
    if duplicate:
        raise ConflictError("A user with this email or phone already exists")

    user = User(
        email=data.email.lower(),
        phone=data.phone,
        full_name=data.full_name,
        hashed_password=hash_password(data.password or data.phone),
        role=UserRole.TENANT,
    )
    return create_tenant_profile(
        db, user, **data.model_dump(exclude={"full_name", "email", "phone", "password"})
    )


def transfer_tenant(db: Session, tenant: Tenant, data: TenantTransfer) -> Tenant:
    if tenant.status == TenantStatus.VACATED:
        raise BusinessRuleError("Cannot allocate a bed to a vacated tenant")
    new_bed = db.get(Bed, data.bed_id)
    if new_bed is None:
        raise NotFoundError("Bed not found")
    if new_bed.status != BedStatus.AVAILABLE:
        raise BusinessRuleError("Selected bed is not available")

    if tenant.bed:
        tenant.bed.status = BedStatus.AVAILABLE
    tenant.bed = new_bed
    tenant.branch_id = new_bed.room.branch_id
    new_bed.status = BedStatus.OCCUPIED
    if data.monthly_rent is not None:
        tenant.monthly_rent = money(data.monthly_rent)
    for vehicle in tenant.vehicles:
        vehicle.branch_id = tenant.branch_id
    return tenant


def vacate_tenant(db: Session, tenant: Tenant, data: TenantVacate) -> Tenant:
    if tenant.status == TenantStatus.VACATED:
        raise BusinessRuleError("Tenant has already vacated")
    if data.check_out_date < tenant.check_in_date:
        raise BusinessRuleError("Check-out date cannot be before check-in date")
    if tenant.bed:
        tenant.bed.status = BedStatus.AVAILABLE
        tenant.bed = None
    tenant.status = TenantStatus.VACATED
    tenant.check_out_date = data.check_out_date
    if data.notes:
        tenant.notes = f"{tenant.notes}\n{data.notes}" if tenant.notes else data.notes
    for vehicle in tenant.vehicles:
        vehicle.is_active = False
    return tenant


def mark_notice(tenant: Tenant, notice_date: date | None) -> None:
    tenant.status = TenantStatus.NOTICE_PERIOD
    tenant.notice_date = notice_date or date.today()
