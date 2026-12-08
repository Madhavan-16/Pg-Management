from __future__ import annotations

from datetime import date
from decimal import Decimal
from typing import TYPE_CHECKING

from sqlalchemy import Date, ForeignKey, Numeric, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base, EncryptedString, TimestampMixin, enum_column
from app.models.enums import Gender, TenantStatus, VehicleType

if TYPE_CHECKING:
    from app.models.billing import Invoice
    from app.models.property import Bed, Branch
    from app.models.user import User


class Tenant(TimestampMixin, Base):
    __tablename__ = "tenants"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), unique=True)
    branch_id: Mapped[int] = mapped_column(ForeignKey("branches.id", ondelete="RESTRICT"), index=True)
    bed_id: Mapped[int | None] = mapped_column(ForeignKey("beds.id", ondelete="SET NULL"), unique=True)

    gender: Mapped[Gender | None] = mapped_column(enum_column(Gender))
    date_of_birth: Mapped[date | None] = mapped_column(Date)
    occupation: Mapped[str | None] = mapped_column(String(100))
    organization: Mapped[str | None] = mapped_column(String(150))
    id_proof_type: Mapped[str | None] = mapped_column(String(50))
    id_proof_number: Mapped[str | None] = mapped_column(EncryptedString)
    permanent_address: Mapped[str | None] = mapped_column(String(500))
    emergency_contact_name: Mapped[str | None] = mapped_column(String(150))
    emergency_contact_phone: Mapped[str | None] = mapped_column(String(20))

    check_in_date: Mapped[date] = mapped_column(Date)
    notice_date: Mapped[date | None] = mapped_column(Date)
    check_out_date: Mapped[date | None] = mapped_column(Date)
    monthly_rent: Mapped[Decimal] = mapped_column(Numeric(10, 2))
    security_deposit: Mapped[Decimal] = mapped_column(Numeric(10, 2), default=Decimal("0"))
    status: Mapped[TenantStatus] = mapped_column(enum_column(TenantStatus), default=TenantStatus.ACTIVE, index=True)
    notes: Mapped[str | None] = mapped_column(Text)

    user: Mapped[User] = relationship(back_populates="tenant_profile")
    branch: Mapped[Branch] = relationship()
    bed: Mapped[Bed | None] = relationship(back_populates="tenant")
    vehicles: Mapped[list[Vehicle]] = relationship(back_populates="tenant", cascade="all, delete-orphan")
    invoices: Mapped[list[Invoice]] = relationship(back_populates="tenant")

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
    def room_id(self) -> int | None:
        return self.bed.room_id if self.bed else None

    @property
    def room_number(self) -> str | None:
        return self.bed.room.room_number if self.bed else None

    @property
    def bed_label(self) -> str | None:
        return self.bed.bed_label if self.bed else None


class Vehicle(TimestampMixin, Base):
    __tablename__ = "vehicles"

    id: Mapped[int] = mapped_column(primary_key=True)
    tenant_id: Mapped[int] = mapped_column(ForeignKey("tenants.id", ondelete="CASCADE"), index=True)
    branch_id: Mapped[int] = mapped_column(ForeignKey("branches.id", ondelete="CASCADE"), index=True)
    vehicle_type: Mapped[VehicleType] = mapped_column(enum_column(VehicleType))
    registration_number: Mapped[str] = mapped_column(String(20), unique=True)
    make_model: Mapped[str | None] = mapped_column(String(100))
    color: Mapped[str | None] = mapped_column(String(30))
    parking_slot: Mapped[str | None] = mapped_column(String(20))
    monthly_fee: Mapped[Decimal] = mapped_column(Numeric(10, 2), default=Decimal("0"))
    is_active: Mapped[bool] = mapped_column(default=True)

    tenant: Mapped[Tenant] = relationship(back_populates="vehicles")
    branch: Mapped[Branch] = relationship()

    @property
    def tenant_name(self) -> str:
        return self.tenant.full_name

    @property
    def branch_name(self) -> str:
        return self.branch.name
