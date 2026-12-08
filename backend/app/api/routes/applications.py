from typing import Annotated

from fastapi import APIRouter, BackgroundTasks, Depends, Query, Request
from sqlalchemy import func, or_, select
from sqlalchemy.orm import selectinload

from app.api.deps import DbSession, ensure_branch_access, require_permissions, scope_to_branches
from app.api.pagination import PageParams, page_params, paginate
from app.core.permissions import Permission
from app.models import Branch, Document, TenantApplication, User
from app.models.enums import ApplicationStatus
from app.schemas.common import Page
from app.schemas.documents import DocumentOut
from app.schemas.registration import (
    ApplicationApprove,
    ApplicationDetail,
    ApplicationOut,
    ApplicationReject,
    PendingCount,
)
from app.services import registrations as registration_service
from app.services.common import get_or_404
from app.services.documents import AuditContext
from app.services.notifications import send_push_notifications

router = APIRouter(prefix="/applications", tags=["Tenant Applications"])
Reviewer = Annotated[User, Depends(require_permissions(Permission.APPLICATION_REVIEW))]


def _load(db, application_id: int, user: User) -> TenantApplication:
    application = get_or_404(db, TenantApplication, application_id)
    ensure_branch_access(user, application.branch_id)
    return application


def _detail(db, application: TenantApplication) -> ApplicationDetail:
    documents = db.scalars(
        select(Document).where(Document.user_id == application.user_id).order_by(Document.created_at)
    ).all()
    detail = ApplicationDetail.model_validate(application)
    detail.documents = [DocumentOut.model_validate(d) for d in documents]
    return detail


@router.get("", response_model=Page[ApplicationOut])
def list_applications(
    db: DbSession,
    user: Reviewer,
    params: Annotated[PageParams, Depends(page_params)],
    branch_id: int | None = None,
    status_filter: Annotated[ApplicationStatus | None, Query(alias="status")] = None,
    search: Annotated[str | None, Query(max_length=100)] = None,
):
    stmt = (
        select(TenantApplication)
        .join(User, User.id == TenantApplication.user_id)
        .options(
            selectinload(TenantApplication.user),
            selectinload(TenantApplication.branch),
            selectinload(TenantApplication.reviewed_by),
        )
        .order_by(TenantApplication.created_at.desc())
    )
    stmt = scope_to_branches(stmt, TenantApplication.branch_id, user)
    if branch_id:
        stmt = stmt.where(TenantApplication.branch_id == branch_id)
    if status_filter:
        stmt = stmt.where(TenantApplication.status == status_filter)
    if search:
        like = f"%{search}%"
        stmt = stmt.where(
            or_(User.full_name.ilike(like), User.email.ilike(like), User.phone.ilike(like), User.username.ilike(like))
        )
    return paginate(db, stmt, params, ApplicationOut)


@router.get("/pending-count", response_model=PendingCount)
def pending_count(db: DbSession, user: Reviewer, branch_id: int | None = None):
    stmt = select(func.count(TenantApplication.id)).where(TenantApplication.status == ApplicationStatus.PENDING)
    stmt = scope_to_branches(stmt, TenantApplication.branch_id, user)
    if branch_id:
        stmt = stmt.where(TenantApplication.branch_id == branch_id)
    return PendingCount(pending=db.scalar(stmt) or 0)


@router.get("/{application_id}", response_model=ApplicationDetail)
def get_application(application_id: int, db: DbSession, user: Reviewer):
    return _detail(db, _load(db, application_id, user))


@router.post("/{application_id}/approve", response_model=ApplicationDetail, summary="Approve and onboard as tenant")
def approve_application(
    application_id: int,
    data: ApplicationApprove,
    background_tasks: BackgroundTasks,
    db: DbSession,
    user: Reviewer,
):
    application = _load(db, application_id, user)
    if data.branch_id and data.branch_id != application.branch_id:
        get_or_404(db, Branch, data.branch_id)
        ensure_branch_access(user, data.branch_id)
    application, messages = registration_service.approve_application(db, application, data, user)
    db.commit()
    background_tasks.add_task(send_push_notifications, messages)
    return _detail(db, application)


@router.post("/{application_id}/reject", response_model=ApplicationDetail)
def reject_application(application_id: int, data: ApplicationReject, request: Request, db: DbSession, user: Reviewer):
    application = _load(db, application_id, user)
    registration_service.reject_application(
        db, application, data.reason, user, AuditContext.from_request(request, user)
    )
    db.commit()
    return _detail(db, application)
