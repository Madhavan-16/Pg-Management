from datetime import datetime

from pydantic import BaseModel, Field

from app.models.enums import (
    ComplaintCategory,
    ComplaintPriority,
    ComplaintStatus,
    NoticeCategory,
    NoticePriority,
)
from app.schemas.common import ORMModel


class ComplaintCreate(BaseModel):
    category: ComplaintCategory
    title: str = Field(min_length=3, max_length=200)
    description: str = Field(min_length=5, max_length=5000)
    priority: ComplaintPriority = ComplaintPriority.MEDIUM
    tenant_id: int | None = Field(default=None, description="Required when staff raise a complaint for a tenant")


class ComplaintUpdate(BaseModel):
    status: ComplaintStatus | None = None
    priority: ComplaintPriority | None = None
    assigned_to: str | None = Field(default=None, max_length=150)
    resolution_notes: str | None = None


class ComplaintOut(ORMModel):
    id: int
    tenant_id: int
    tenant_name: str
    room_number: str | None
    branch_id: int
    branch_name: str
    category: ComplaintCategory
    title: str
    description: str
    priority: ComplaintPriority
    status: ComplaintStatus
    assigned_to: str | None
    resolution_notes: str | None
    resolved_at: datetime | None
    created_at: datetime
    updated_at: datetime


class NoticeCreate(BaseModel):
    branch_id: int | None = Field(default=None, description="Leave empty to publish to all branches")
    title: str = Field(min_length=3, max_length=200)
    content: str = Field(min_length=3)
    category: NoticeCategory = NoticeCategory.GENERAL
    priority: NoticePriority = NoticePriority.NORMAL
    is_pinned: bool = False
    expires_at: datetime | None = None
    send_push: bool = True


class NoticeUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=3, max_length=200)
    content: str | None = None
    category: NoticeCategory | None = None
    priority: NoticePriority | None = None
    is_pinned: bool | None = None
    expires_at: datetime | None = None


class NoticeOut(ORMModel):
    id: int
    branch_id: int | None
    branch_name: str
    title: str
    content: str
    category: NoticeCategory
    priority: NoticePriority
    is_pinned: bool
    expires_at: datetime | None
    published_by_name: str | None
    created_at: datetime


class NotificationOut(ORMModel):
    id: int
    title: str
    body: str
    type: str
    data: dict | None
    is_read: bool
    created_at: datetime


class UnreadCount(BaseModel):
    unread: int
