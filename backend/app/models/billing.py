from __future__ import annotations

from datetime import date
from decimal import Decimal
from typing import TYPE_CHECKING

from sqlalchemy import CheckConstraint, Date, ForeignKey, Numeric, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base, TimestampMixin, enum_column
from app.models.enums import InvoiceStatus, PaymentMethod

if TYPE_CHECKING:
    from app.models.property import Branch, Room, SharedArea
    from app.models.tenant import Tenant
    from app.models.user import User


class ElectricityBill(TimestampMixin, Base):
    """A monthly meter reading for either a room or a shared area (exactly one of the two)."""

    __tablename__ = "electricity_bills"
    __table_args__ = (
        UniqueConstraint("room_id", "billing_month", name="uq_electricity_room_month"),
        UniqueConstraint("shared_area_id", "billing_month", name="uq_electricity_shared_area_month"),
        CheckConstraint("(room_id IS NULL) <> (shared_area_id IS NULL)", name="single_meter"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    room_id: Mapped[int | None] = mapped_column(ForeignKey("rooms.id", ondelete="CASCADE"), index=True)
    shared_area_id: Mapped[int | None] = mapped_column(
        ForeignKey("shared_areas.id", ondelete="CASCADE"), index=True
    )
    branch_id: Mapped[int] = mapped_column(ForeignKey("branches.id", ondelete="CASCADE"), index=True)
    billing_month: Mapped[date] = mapped_column(Date, index=True)
    previous_reading: Mapped[Decimal] = mapped_column(Numeric(12, 2))
    current_reading: Mapped[Decimal] = mapped_column(Numeric(12, 2))
    units_consumed: Mapped[Decimal] = mapped_column(Numeric(12, 2))
    rate_per_unit: Mapped[Decimal] = mapped_column(Numeric(10, 2))
    total_amount: Mapped[Decimal] = mapped_column(Numeric(12, 2))
    occupant_count: Mapped[int] = mapped_column(default=0)
    per_tenant_amount: Mapped[Decimal] = mapped_column(Numeric(12, 2))
    notes: Mapped[str | None] = mapped_column(Text)

    room: Mapped[Room | None] = relationship()
    shared_area: Mapped[SharedArea | None] = relationship()
    branch: Mapped[Branch] = relationship()

    @property
    def room_number(self) -> str | None:
        return self.room.room_number if self.room else None

    @property
    def shared_area_name(self) -> str | None:
        return self.shared_area.name if self.shared_area else None

    @property
    def meter_label(self) -> str:
        if self.shared_area:
            rooms = ", ".join(room.room_number for room in self.shared_area.rooms)
            return f"{self.shared_area.name} (shared: {rooms})" if rooms else self.shared_area.name
        return f"Room {self.room_number}"

    @property
    def branch_name(self) -> str:
        return self.branch.name


class Invoice(TimestampMixin, Base):
    __tablename__ = "invoices"
    __table_args__ = (UniqueConstraint("tenant_id", "billing_month", name="uq_invoices_tenant_month"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    invoice_number: Mapped[str] = mapped_column(String(40), unique=True)
    tenant_id: Mapped[int] = mapped_column(ForeignKey("tenants.id", ondelete="CASCADE"), index=True)
    branch_id: Mapped[int] = mapped_column(ForeignKey("branches.id", ondelete="CASCADE"), index=True)
    billing_month: Mapped[date] = mapped_column(Date, index=True)
    rent_amount: Mapped[Decimal] = mapped_column(Numeric(12, 2), default=Decimal("0"))
    electricity_amount: Mapped[Decimal] = mapped_column(Numeric(12, 2), default=Decimal("0"))
    parking_amount: Mapped[Decimal] = mapped_column(Numeric(12, 2), default=Decimal("0"))
    other_charges: Mapped[Decimal] = mapped_column(Numeric(12, 2), default=Decimal("0"))
    discount: Mapped[Decimal] = mapped_column(Numeric(12, 2), default=Decimal("0"))
    total_amount: Mapped[Decimal] = mapped_column(Numeric(12, 2), default=Decimal("0"))
    paid_amount: Mapped[Decimal] = mapped_column(Numeric(12, 2), default=Decimal("0"))
    due_date: Mapped[date] = mapped_column(Date)
    status: Mapped[InvoiceStatus] = mapped_column(
        enum_column(InvoiceStatus), default=InvoiceStatus.PENDING, index=True
    )
    notes: Mapped[str | None] = mapped_column(Text)

    tenant: Mapped[Tenant] = relationship(back_populates="invoices")
    branch: Mapped[Branch] = relationship()
    payments: Mapped[list[Payment]] = relationship(
        back_populates="invoice", cascade="all, delete-orphan", order_by="Payment.paid_on"
    )

    @property
    def balance(self) -> Decimal:
        return Decimal(self.total_amount or 0) - Decimal(self.paid_amount or 0)

    @property
    def tenant_name(self) -> str:
        return self.tenant.full_name

    @property
    def branch_name(self) -> str:
        return self.branch.name

    @property
    def room_number(self) -> str | None:
        return self.tenant.room_number


class Payment(TimestampMixin, Base):
    __tablename__ = "payments"

    id: Mapped[int] = mapped_column(primary_key=True)
    invoice_id: Mapped[int] = mapped_column(ForeignKey("invoices.id", ondelete="CASCADE"), index=True)
    tenant_id: Mapped[int] = mapped_column(ForeignKey("tenants.id", ondelete="CASCADE"), index=True)
    branch_id: Mapped[int] = mapped_column(ForeignKey("branches.id", ondelete="CASCADE"), index=True)
    amount: Mapped[Decimal] = mapped_column(Numeric(12, 2))
    method: Mapped[PaymentMethod] = mapped_column(enum_column(PaymentMethod))
    reference: Mapped[str | None] = mapped_column(String(100))
    paid_on: Mapped[date] = mapped_column(Date, index=True)
    recorded_by_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    notes: Mapped[str | None] = mapped_column(Text)

    invoice: Mapped[Invoice] = relationship(back_populates="payments")
    tenant: Mapped[Tenant] = relationship()
    recorded_by: Mapped[User | None] = relationship()

    @property
    def invoice_number(self) -> str:
        return self.invoice.invoice_number

    @property
    def tenant_name(self) -> str:
        return self.tenant.full_name
