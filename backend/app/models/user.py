from __future__ import annotations

from datetime import datetime
from typing import TYPE_CHECKING

from sqlalchemy import ForeignKey, String
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base, TimestampMixin, UTCDateTime, enum_column
from app.models.enums import UserRole

if TYPE_CHECKING:
    from app.models.documents import TenantApplication
    from app.models.property import Branch
    from app.models.tenant import Tenant


class User(TimestampMixin, Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(primary_key=True)
    email: Mapped[str] = mapped_column(String(255), unique=True, index=True)
    phone: Mapped[str | None] = mapped_column(String(20), unique=True, index=True)
    username: Mapped[str | None] = mapped_column(String(50), unique=True, index=True)
    full_name: Mapped[str] = mapped_column(String(150))
    hashed_password: Mapped[str] = mapped_column(String(255))
    role: Mapped[UserRole] = mapped_column(enum_column(UserRole), default=UserRole.TENANT, index=True)
    is_active: Mapped[bool] = mapped_column(default=True)
    # Branch assignment for managers; tenants are linked through their tenant profile.
    branch_id: Mapped[int | None] = mapped_column(ForeignKey("branches.id", ondelete="SET NULL"))
    push_token: Mapped[str | None] = mapped_column(String(255))
    last_login_at: Mapped[datetime | None] = mapped_column(UTCDateTime)

    branch: Mapped[Branch | None] = relationship(foreign_keys=[branch_id])
    tenant_profile: Mapped[Tenant | None] = relationship(back_populates="user", uselist=False)
    application: Mapped[TenantApplication | None] = relationship(
        back_populates="user", uselist=False, foreign_keys="TenantApplication.user_id"
    )

    @property
    def tenant_id(self) -> int | None:
        return self.tenant_profile.id if self.tenant_profile else None

    @property
    def branch_name(self) -> str | None:
        if self.branch:
            return self.branch.name
        if self.tenant_profile and self.tenant_profile.branch:
            return self.tenant_profile.branch.name
        return None
