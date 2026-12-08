from typing import Annotated

from fastapi import APIRouter, BackgroundTasks, Depends, Query, status
from sqlalchemy import or_, select
from sqlalchemy.orm import selectinload

from app.api.deps import DbSession, ensure_branch_access, require_permissions, scope_to_branches
from app.api.pagination import PageParams, page_params, paginate
from app.core.exceptions import BusinessRuleError, NotFoundError, PermissionDeniedError
from app.core.permissions import Permission, has_permissions
from app.db.base import utcnow
from app.models import Complaint, Tenant, User
from app.models.enums import (
    ComplaintCategory,
    ComplaintPriority,
    ComplaintStatus,
    TenantStatus,
    UserRole,
)
from app.schemas.common import Page
from app.schemas.engagement import ComplaintCreate, ComplaintOut, ComplaintUpdate
from app.services.common import get_or_404
from app.services.notifications import notify_users, send_push_notifications

router = APIRouter(prefix="/complaints", tags=["Complaints"])
Reader = Annotated[User, Depends(require_permissions(Permission.COMPLAINT_READ))]
Creator = Annotated[User, Depends(require_permissions(Permission.COMPLAINT_CREATE))]
Manager = Annotated[User, Depends(require_permissions(Permission.COMPLAINT_MANAGE))]

STATUS_LABELS = {
    ComplaintStatus.OPEN: "reopened",
    ComplaintStatus.IN_PROGRESS: "in progress",
    ComplaintStatus.RESOLVED: "resolved",
    ComplaintStatus.CLOSED: "closed",
    ComplaintStatus.REJECTED: "rejected",
}


def _load_complaint(db, complaint_id: int, user: User) -> Complaint:
    complaint = get_or_404(db, Complaint, complaint_id)
    if user.role == UserRole.TENANT:
        if user.tenant_id != complaint.tenant_id:
            raise NotFoundError("Complaint not found")
    else:
        ensure_branch_access(user, complaint.branch_id)
    return complaint


@router.get("", response_model=Page[ComplaintOut])
def list_complaints(
    db: DbSession,
    user: Reader,
    params: Annotated[PageParams, Depends(page_params)],
    branch_id: int | None = None,
    status_filter: Annotated[ComplaintStatus | None, Query(alias="status")] = None,
    category: ComplaintCategory | None = None,
    priority: ComplaintPriority | None = None,
    search: Annotated[str | None, Query(max_length=100)] = None,
):
    stmt = (
        select(Complaint)
        .join(Tenant, Tenant.id == Complaint.tenant_id)
        .join(User, User.id == Tenant.user_id)
        .options(
            selectinload(Complaint.tenant).selectinload(Tenant.user),
            selectinload(Complaint.tenant).selectinload(Tenant.bed),
            selectinload(Complaint.branch),
        )
        .order_by(Complaint.created_at.desc())
    )
    if user.role == UserRole.TENANT:
        stmt = stmt.where(Complaint.tenant_id == user.tenant_id)
    else:
        stmt = scope_to_branches(stmt, Complaint.branch_id, user)
    if branch_id:
        stmt = stmt.where(Complaint.branch_id == branch_id)
    if status_filter:
        stmt = stmt.where(Complaint.status == status_filter)
    if category:
        stmt = stmt.where(Complaint.category == category)
    if priority:
        stmt = stmt.where(Complaint.priority == priority)
    if search:
        like = f"%{search}%"
        stmt = stmt.where(or_(Complaint.title.ilike(like), User.full_name.ilike(like)))
    return paginate(db, stmt, params, ComplaintOut)


@router.post("", response_model=ComplaintOut, status_code=status.HTTP_201_CREATED)
def create_complaint(data: ComplaintCreate, db: DbSession, user: Creator, background: BackgroundTasks):
    if user.role == UserRole.TENANT:
        tenant = user.tenant_profile
        if tenant is None or tenant.status == TenantStatus.VACATED:
            raise PermissionDeniedError("Only current tenants can raise complaints")
    else:
        if not data.tenant_id:
            raise BusinessRuleError("tenant_id is required when raising a complaint on behalf of a tenant")
        tenant = get_or_404(db, Tenant, data.tenant_id)
        ensure_branch_access(user, tenant.branch_id)

    complaint = Complaint(
        tenant_id=tenant.id,
        branch_id=tenant.branch_id,
        category=data.category,
        title=data.title,
        description=data.description,
        priority=data.priority,
    )
    db.add(complaint)
    db.flush()

    staff = db.scalars(
        select(User).where(
            User.is_active.is_(True),
            or_(User.role == UserRole.ADMIN, (User.role == UserRole.MANAGER) & (User.branch_id == tenant.branch_id)),
        )
    ).all()
    messages = notify_users(
        db,
        staff,
        f"New complaint: {complaint.title}",
        f"{tenant.full_name} ({tenant.room_number or 'no room'}) raised a {data.priority.value} "
        f"priority {data.category.value} complaint.",
        "complaint",
        {"complaint_id": complaint.id},
    )
    db.commit()
    db.refresh(complaint)
    background.add_task(send_push_notifications, messages)
    return complaint


@router.get("/{complaint_id}", response_model=ComplaintOut)
def get_complaint(complaint_id: int, db: DbSession, user: Reader):
    return _load_complaint(db, complaint_id, user)


@router.patch("/{complaint_id}", response_model=ComplaintOut)
def update_complaint(
    complaint_id: int, data: ComplaintUpdate, db: DbSession, user: Manager, background: BackgroundTasks
):
    complaint = _load_complaint(db, complaint_id, user)
    changes = data.model_dump(exclude_unset=True)
    previous_status = complaint.status
    for field, value in changes.items():
        setattr(complaint, field, value)

    messages = []
    if complaint.status != previous_status:
        if complaint.status in (ComplaintStatus.RESOLVED, ComplaintStatus.CLOSED):
            complaint.resolved_at = complaint.resolved_at or utcnow()
        elif complaint.status in (ComplaintStatus.OPEN, ComplaintStatus.IN_PROGRESS):
            complaint.resolved_at = None
        messages = notify_users(
            db,
            [complaint.tenant.user],
            "Complaint update",
            f"Your complaint '{complaint.title}' is now {STATUS_LABELS[complaint.status]}.",
            "complaint",
            {"complaint_id": complaint.id},
        )
    db.commit()
    db.refresh(complaint)
    background.add_task(send_push_notifications, messages)
    return complaint


@router.delete("/{complaint_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_complaint(complaint_id: int, db: DbSession, user: Reader):
    complaint = _load_complaint(db, complaint_id, user)
    is_owner_open = user.role == UserRole.TENANT and complaint.status == ComplaintStatus.OPEN
    if not (is_owner_open or has_permissions(user.role, Permission.COMPLAINT_MANAGE)):
        raise PermissionDeniedError("Only open complaints can be withdrawn")
    db.delete(complaint)
    db.commit()
