from typing import Annotated

from fastapi import APIRouter, BackgroundTasks, Depends, status
from sqlalchemy import or_, select
from sqlalchemy.orm import selectinload

from app.api.deps import DbSession, allowed_branch_ids, ensure_branch_access, require_permissions
from app.core.exceptions import BusinessRuleError, NotFoundError
from app.core.permissions import Permission
from app.db.base import utcnow
from app.models import Branch, Notice, User
from app.models.enums import NoticeCategory, UserRole
from app.schemas.common import Message
from app.schemas.engagement import NoticeCreate, NoticeOut, NoticeUpdate
from app.services.common import get_or_404
from app.services.notifications import branch_tenant_users, notify_users, send_push_notifications

router = APIRouter(prefix="/notices", tags=["Notices & Announcements"])
Reader = Annotated[User, Depends(require_permissions(Permission.NOTICE_READ))]
Writer = Annotated[User, Depends(require_permissions(Permission.NOTICE_WRITE))]


def visible_notices_stmt(user: User, include_expired: bool = False):
    stmt = (
        select(Notice)
        .options(selectinload(Notice.branch), selectinload(Notice.published_by))
        .order_by(Notice.is_pinned.desc(), Notice.created_at.desc())
    )
    branch_ids = allowed_branch_ids(user)
    if branch_ids is not None:
        stmt = stmt.where(or_(Notice.branch_id.is_(None), Notice.branch_id.in_(branch_ids)))
    if not include_expired:
        stmt = stmt.where(or_(Notice.expires_at.is_(None), Notice.expires_at > utcnow()))
    return stmt


def _load_editable(db, notice_id: int, user: User) -> Notice:
    notice = get_or_404(db, Notice, notice_id)
    if notice.branch_id is None:
        if user.role != UserRole.ADMIN:
            raise NotFoundError("Notice not found")
    else:
        ensure_branch_access(user, notice.branch_id)
    return notice


@router.get("", response_model=list[NoticeOut])
def list_notices(
    db: DbSession,
    user: Reader,
    branch_id: int | None = None,
    category: NoticeCategory | None = None,
    include_expired: bool = False,
):
    stmt = visible_notices_stmt(user, include_expired and user.role != UserRole.TENANT)
    if branch_id:
        stmt = stmt.where(or_(Notice.branch_id == branch_id, Notice.branch_id.is_(None)))
    if category:
        stmt = stmt.where(Notice.category == category)
    return db.scalars(stmt.limit(200)).all()


@router.post("", response_model=NoticeOut, status_code=status.HTTP_201_CREATED)
def create_notice(data: NoticeCreate, db: DbSession, user: Writer, background: BackgroundTasks):
    if data.branch_id is None:
        if user.role != UserRole.ADMIN:
            raise BusinessRuleError("Only admins can publish notices to all branches")
    else:
        get_or_404(db, Branch, data.branch_id)
        ensure_branch_access(user, data.branch_id)

    notice = Notice(**data.model_dump(exclude={"send_push"}), published_by_id=user.id)
    db.add(notice)
    db.flush()
    messages = []
    if data.send_push:
        messages = notify_users(
            db,
            branch_tenant_users(db, data.branch_id),
            f"📢 {notice.title}",
            notice.content[:180],
            "notice",
            {"notice_id": notice.id},
        )
    db.commit()
    db.refresh(notice)
    background.add_task(send_push_notifications, messages)
    return notice


@router.get("/{notice_id}", response_model=NoticeOut)
def get_notice(notice_id: int, db: DbSession, user: Reader):
    notice = db.scalar(visible_notices_stmt(user, include_expired=user.role != UserRole.TENANT).where(Notice.id == notice_id))
    if notice is None:
        raise NotFoundError("Notice not found")
    return notice


@router.patch("/{notice_id}", response_model=NoticeOut)
def update_notice(notice_id: int, data: NoticeUpdate, db: DbSession, user: Writer):
    notice = _load_editable(db, notice_id, user)
    for field, value in data.model_dump(exclude_unset=True).items():
        setattr(notice, field, value)
    db.commit()
    db.refresh(notice)
    return notice


@router.delete("/{notice_id}", response_model=Message)
def delete_notice(notice_id: int, db: DbSession, user: Writer):
    notice = _load_editable(db, notice_id, user)
    db.delete(notice)
    db.commit()
    return Message(message="Notice deleted")
