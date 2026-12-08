from typing import Annotated

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy import or_, select
from sqlalchemy.orm import selectinload

from app.api.deps import DbSession, ensure_branch_access, require_permissions, scope_to_branches
from app.api.pagination import PageParams, page_params, paginate
from app.core.exceptions import BusinessRuleError, ConflictError
from app.core.permissions import Permission
from app.models import Bed, Branch, Tenant, User
from app.models.enums import TenantStatus
from app.schemas.common import Page
from app.schemas.tenant import TenantCreate, TenantOut, TenantTransfer, TenantUpdate, TenantVacate
from app.services import tenants as tenant_service
from app.services.common import get_or_404, money

router = APIRouter(prefix="/tenants", tags=["Tenants"])
Reader = Annotated[User, Depends(require_permissions(Permission.TENANT_READ))]
Writer = Annotated[User, Depends(require_permissions(Permission.TENANT_WRITE))]


def _load_tenant(db, tenant_id: int, user: User) -> Tenant:
    tenant = get_or_404(db, Tenant, tenant_id)
    ensure_branch_access(user, tenant.branch_id)
    return tenant


@router.get("", response_model=Page[TenantOut])
def list_tenants(
    db: DbSession,
    user: Reader,
    params: Annotated[PageParams, Depends(page_params)],
    branch_id: int | None = None,
    status_filter: Annotated[TenantStatus | None, Query(alias="status")] = None,
    search: Annotated[str | None, Query(max_length=100)] = None,
):
    stmt = (
        select(Tenant)
        .join(User, User.id == Tenant.user_id)
        .options(
            selectinload(Tenant.user),
            selectinload(Tenant.branch),
            selectinload(Tenant.bed).selectinload(Bed.room),
        )
        .order_by(Tenant.created_at.desc())
    )
    stmt = scope_to_branches(stmt, Tenant.branch_id, user)
    if branch_id:
        stmt = stmt.where(Tenant.branch_id == branch_id)
    if status_filter:
        stmt = stmt.where(Tenant.status == status_filter)
    if search:
        like = f"%{search}%"
        stmt = stmt.where(or_(User.full_name.ilike(like), User.email.ilike(like), User.phone.ilike(like)))
    return paginate(db, stmt, params, TenantOut)


@router.post("", response_model=TenantOut, status_code=status.HTTP_201_CREATED, summary="Onboard a new tenant")
def create_tenant(data: TenantCreate, db: DbSession, user: Writer):
    get_or_404(db, Branch, data.branch_id)
    ensure_branch_access(user, data.branch_id)
    tenant = tenant_service.onboard_tenant(db, data)
    db.commit()
    db.refresh(tenant)
    return tenant


@router.get("/{tenant_id}", response_model=TenantOut)
def get_tenant(tenant_id: int, db: DbSession, user: Reader):
    return _load_tenant(db, tenant_id, user)


@router.patch("/{tenant_id}", response_model=TenantOut)
def update_tenant(tenant_id: int, data: TenantUpdate, db: DbSession, user: Writer):
    tenant = _load_tenant(db, tenant_id, user)
    changes = data.model_dump(exclude_unset=True)

    if changes.get("phone") and changes["phone"] != tenant.user.phone:
        if db.scalar(select(User.id).where(User.phone == changes["phone"], User.id != tenant.user_id)):
            raise ConflictError("Another user already uses this phone number")
        tenant.user.phone = changes.pop("phone")
    else:
        changes.pop("phone", None)
    full_name = changes.pop("full_name", None)
    if full_name:
        tenant.user.full_name = full_name

    if "check_in_date" in changes and tenant.check_out_date and changes["check_in_date"] > tenant.check_out_date:
        raise BusinessRuleError("Check-in date cannot be after the check-out date")

    new_status = changes.pop("status", None)
    notice_date = changes.pop("notice_date", None)
    if new_status == TenantStatus.NOTICE_PERIOD:
        tenant_service.mark_notice(tenant, notice_date)
    elif new_status == TenantStatus.ACTIVE:
        tenant.status = TenantStatus.ACTIVE
        tenant.notice_date = None
    elif notice_date:
        tenant.notice_date = notice_date

    for field in ("monthly_rent", "security_deposit"):
        if field in changes and changes[field] is not None:
            changes[field] = money(changes[field])
    for field, value in changes.items():
        setattr(tenant, field, value)
    db.commit()
    db.refresh(tenant)
    return tenant


@router.post("/{tenant_id}/transfer", response_model=TenantOut, summary="Allocate or change a tenant's bed")
def transfer_tenant(tenant_id: int, data: TenantTransfer, db: DbSession, user: Writer):
    tenant = _load_tenant(db, tenant_id, user)
    bed = get_or_404(db, Bed, data.bed_id)
    ensure_branch_access(user, bed.room.branch_id)
    tenant_service.transfer_tenant(db, tenant, data)
    db.commit()
    db.refresh(tenant)
    return tenant


@router.post("/{tenant_id}/vacate", response_model=TenantOut, summary="Check a tenant out and free the bed")
def vacate_tenant(tenant_id: int, data: TenantVacate, db: DbSession, user: Writer):
    tenant = _load_tenant(db, tenant_id, user)
    tenant_service.vacate_tenant(db, tenant, data)
    db.commit()
    db.refresh(tenant)
    return tenant
