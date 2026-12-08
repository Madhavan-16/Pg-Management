from __future__ import annotations

from datetime import datetime
from typing import TYPE_CHECKING

from sqlalchemy import JSON, ForeignKey, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base, TimestampMixin, UTCDateTime, enum_column
from app.models.enums import (
    ComplaintCategory,
    ComplaintPriority,
    ComplaintStatus,
    NoticeCategory,
    NoticePriority,
)

if TYPE_CHECKING:
    from app.models.property import Branch
    from app.models.tenant import Tenant
    from app.models.user import User


class Complaint(TimestampMixin, Base):
    __tablename__ = "complaints"

    id: Mapped[int] = mapped_column(primary_key=True)
    tenant_id: Mapped[int] = mapped_column(ForeignKey("tenants.id", ondelete="CASCADE"), index=True)
    branch_id: Mapped[int] = mapped_column(ForeignKey("branches.id", ondelete="CASCADE"), index=True)
    category: Mapped[ComplaintCategory] = mapped_column(enum_column(ComplaintCategory))
    title: Mapped[str] = mapped_column(String(200))
    description: Mapped[str] = mapped_column(Text)
    priority: Mapped[ComplaintPriority] = mapped_column(
        enum_column(ComplaintPriority), default=ComplaintPriority.MEDIUM
    )
    status: Mapped[ComplaintStatus] = mapped_column(
        enum_column(ComplaintStatus), default=ComplaintStatus.OPEN, index=True
    )
    assigned_to: Mapped[str | None] = mapped_column(String(150))
    resolution_notes: Mapped[str | None] = mapped_column(Text)
    resolved_at: Mapped[datetime | None] = mapped_column(UTCDateTime)

    tenant: Mapped[Tenant] = relationship()
    branch: Mapped[Branch] = relationship()

    @property
    def tenant_name(self) -> str:
        return self.tenant.full_name

    @property
    def room_number(self) -> str | None:
        return self.tenant.room_number

    @property
    def branch_name(self) -> str:
        return self.branch.name


class Notice(TimestampMixin, Base):
    __tablename__ = "notices"

    id: Mapped[int] = mapped_column(primary_key=True)
    # NULL branch means the notice is broadcast to every branch.
    branch_id: Mapped[int | None] = mapped_column(ForeignKey("branches.id", ondelete="CASCADE"), index=True)
    title: Mapped[str] = mapped_column(String(200))
    content: Mapped[str] = mapped_column(Text)
    category: Mapped[NoticeCategory] = mapped_column(enum_column(NoticeCategory), default=NoticeCategory.GENERAL)
    priority: Mapped[NoticePriority] = mapped_column(enum_column(NoticePriority), default=NoticePriority.NORMAL)
    is_pinned: Mapped[bool] = mapped_column(default=False)
    expires_at: Mapped[datetime | None] = mapped_column(UTCDateTime)
    published_by_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))

    branch: Mapped[Branch | None] = relationship()
    published_by: Mapped[User | None] = relationship()

    @property
    def branch_name(self) -> str:
        return self.branch.name if self.branch else "All Branches"

    @property
    def published_by_name(self) -> str | None:
        return self.published_by.full_name if self.published_by else None


class Notification(TimestampMixin, Base):
    __tablename__ = "notifications"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    title: Mapped[str] = mapped_column(String(200))
    body: Mapped[str] = mapped_column(Text)
    type: Mapped[str] = mapped_column(String(30), default="general")
    data: Mapped[dict | None] = mapped_column(JSON)
    is_read: Mapped[bool] = mapped_column(default=False, index=True)
