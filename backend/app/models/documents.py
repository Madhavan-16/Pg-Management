from __future__ import annotations

from datetime import date, datetime
from typing import TYPE_CHECKING

from sqlalchemy import Date, ForeignKey, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.crypto import mask_identifier
from app.db.base import Base, EncryptedString, TimestampMixin, UTCDateTime, enum_column, utcnow
from app.models.enums import ApplicationStatus, DocumentAction, DocumentType, Gender

if TYPE_CHECKING:
    from app.models.property import Branch
    from app.models.tenant import Tenant
    from app.models.user import User


class TenantApplication(TimestampMixin, Base):
    """A self sign-up awaiting staff review. The linked user stays inactive until approval."""

    __tablename__ = "tenant_applications"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), unique=True)
    branch_id: Mapped[int] = mapped_column(ForeignKey("branches.id", ondelete="CASCADE"), index=True)
    status: Mapped[ApplicationStatus] = mapped_column(
        enum_column(ApplicationStatus), default=ApplicationStatus.PENDING, index=True
    )

    gender: Mapped[Gender | None] = mapped_column(enum_column(Gender))
    date_of_birth: Mapped[date | None] = mapped_column(Date)
    occupation: Mapped[str | None] = mapped_column(String(100))
    organization: Mapped[str | None] = mapped_column(String(150))
    id_proof_type: Mapped[str | None] = mapped_column(String(50))
    id_proof_number: Mapped[str | None] = mapped_column(EncryptedString)
    permanent_address: Mapped[str | None] = mapped_column(String(500))
    emergency_contact_name: Mapped[str | None] = mapped_column(String(150))
    emergency_contact_phone: Mapped[str | None] = mapped_column(String(20))
    preferred_check_in_date: Mapped[date | None] = mapped_column(Date)
    message: Mapped[str | None] = mapped_column(Text)
    consent_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)

    reviewed_by_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    reviewed_at: Mapped[datetime | None] = mapped_column(UTCDateTime)
    review_notes: Mapped[str | None] = mapped_column(Text)
    tenant_id: Mapped[int | None] = mapped_column(ForeignKey("tenants.id", ondelete="SET NULL"))

    user: Mapped[User] = relationship(back_populates="application", foreign_keys=[user_id])
    branch: Mapped[Branch] = relationship()
    reviewed_by: Mapped[User | None] = relationship(foreign_keys=[reviewed_by_id])
    tenant: Mapped[Tenant | None] = relationship()

    @property
    def full_name(self) -> str:
        return self.user.full_name

    @property
    def email(self) -> str:
        return self.user.email

    @property
    def phone(self) -> str | None:
        return self.user.phone

    @property
    def username(self) -> str | None:
        return self.user.username

    @property
    def branch_name(self) -> str:
        return self.branch.name

    @property
    def reviewed_by_name(self) -> str | None:
        return self.reviewed_by.full_name if self.reviewed_by else None


class Document(TimestampMixin, Base):
    """An encrypted identity document. Owned by a user so it survives the application -> tenant transition."""

    __tablename__ = "documents"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    doc_type: Mapped[DocumentType] = mapped_column(enum_column(DocumentType))
    label: Mapped[str | None] = mapped_column(String(100))
    document_number: Mapped[str | None] = mapped_column(EncryptedString)
    original_filename: Mapped[str] = mapped_column(String(255))
    content_type: Mapped[str] = mapped_column(String(50))
    size_bytes: Mapped[int]
    sha256: Mapped[str] = mapped_column(String(64))
    storage_key: Mapped[str] = mapped_column(String(64), unique=True)
    wrapped_key: Mapped[str] = mapped_column(Text)
    uploaded_by_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    verified_by_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    verified_at: Mapped[datetime | None] = mapped_column(UTCDateTime)

    owner: Mapped[User] = relationship(foreign_keys=[user_id])
    uploaded_by: Mapped[User | None] = relationship(foreign_keys=[uploaded_by_id])
    verified_by: Mapped[User | None] = relationship(foreign_keys=[verified_by_id])

    @property
    def document_number_masked(self) -> str | None:
        return mask_identifier(self.document_number)

    @property
    def is_verified(self) -> bool:
        return self.verified_at is not None

    @property
    def uploaded_by_name(self) -> str | None:
        return self.uploaded_by.full_name if self.uploaded_by else None

    @property
    def verified_by_name(self) -> str | None:
        return self.verified_by.full_name if self.verified_by else None


class DocumentAccessLog(Base):
    """Append-only audit trail. Rows outlive the document so deletions remain traceable."""

    __tablename__ = "document_access_logs"

    id: Mapped[int] = mapped_column(primary_key=True)
    document_id: Mapped[int | None] = mapped_column(ForeignKey("documents.id", ondelete="SET NULL"), index=True)
    owner_user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), index=True)
    actor_user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    action: Mapped[DocumentAction] = mapped_column(enum_column(DocumentAction))
    description: Mapped[str | None] = mapped_column(String(255))
    ip_address: Mapped[str | None] = mapped_column(String(45))
    user_agent: Mapped[str | None] = mapped_column(String(255))
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow, index=True)

    actor: Mapped[User | None] = relationship(foreign_keys=[actor_user_id])

    @property
    def actor_name(self) -> str:
        return self.actor.full_name if self.actor else "System"
