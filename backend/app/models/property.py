from __future__ import annotations

from decimal import Decimal
from typing import TYPE_CHECKING

from sqlalchemy import Column, ForeignKey, Numeric, String, Table, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base, TimestampMixin, enum_column
from app.models.enums import BedStatus, RoomType, TenantStatus

if TYPE_CHECKING:
    from app.models.tenant import Tenant


class Branch(TimestampMixin, Base):
    __tablename__ = "branches"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(150), unique=True)
    code: Mapped[str] = mapped_column(String(20), unique=True)
    address: Mapped[str] = mapped_column(String(500))
    city: Mapped[str] = mapped_column(String(100))
    state: Mapped[str | None] = mapped_column(String(100))
    pincode: Mapped[str | None] = mapped_column(String(12))
    phone: Mapped[str | None] = mapped_column(String(20))
    email: Mapped[str | None] = mapped_column(String(255))
    electricity_rate: Mapped[Decimal] = mapped_column(Numeric(10, 2), default=Decimal("8.00"))
    parking_fee_two_wheeler: Mapped[Decimal] = mapped_column(Numeric(10, 2), default=Decimal("0"))
    parking_fee_four_wheeler: Mapped[Decimal] = mapped_column(Numeric(10, 2), default=Decimal("0"))
    total_parking_slots: Mapped[int] = mapped_column(default=0)
    amenities: Mapped[str | None] = mapped_column(Text)
    is_active: Mapped[bool] = mapped_column(default=True)

    rooms: Mapped[list[Room]] = relationship(back_populates="branch", cascade="all, delete-orphan")


shared_area_rooms = Table(
    "shared_area_rooms",
    Base.metadata,
    Column("shared_area_id", ForeignKey("shared_areas.id", ondelete="CASCADE"), primary_key=True),
    Column("room_id", ForeignKey("rooms.id", ondelete="CASCADE"), primary_key=True, index=True),
)


class SharedArea(TimestampMixin, Base):
    """A bathroom shared by one room and one hall on the same floor.

    Its electricity bill is split equally between everyone living in the linked room and hall.
    """

    __tablename__ = "shared_areas"
    __table_args__ = (UniqueConstraint("branch_id", "name", name="uq_shared_areas_branch_name"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    branch_id: Mapped[int] = mapped_column(ForeignKey("branches.id", ondelete="CASCADE"), index=True)
    name: Mapped[str] = mapped_column(String(100))
    meter_number: Mapped[str | None] = mapped_column(String(50))
    description: Mapped[str | None] = mapped_column(Text)
    is_active: Mapped[bool] = mapped_column(default=True)

    branch: Mapped[Branch] = relationship()
    rooms: Mapped[list[Room]] = relationship(
        secondary=shared_area_rooms, back_populates="shared_areas", order_by="Room.room_number"
    )

    @property
    def branch_name(self) -> str:
        return self.branch.name

    @property
    def room_ids(self) -> list[int]:
        return [room.id for room in self.rooms]

    @property
    def occupant_count(self) -> int:
        return sum(room.occupied_beds for room in self.rooms)

    @property
    def room_id(self) -> int | None:
        match = next((room for room in self.rooms if not room.is_hall), None)
        return match.id if match else None

    @property
    def hall_id(self) -> int | None:
        match = next((room for room in self.rooms if room.is_hall), None)
        return match.id if match else None


class Room(TimestampMixin, Base):
    __tablename__ = "rooms"
    __table_args__ = (UniqueConstraint("branch_id", "room_number", name="uq_rooms_branch_room_number"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    branch_id: Mapped[int] = mapped_column(ForeignKey("branches.id", ondelete="CASCADE"), index=True)
    room_number: Mapped[str] = mapped_column(String(20))
    floor: Mapped[int] = mapped_column(default=0)
    room_type: Mapped[RoomType] = mapped_column(enum_column(RoomType), default=RoomType.DOUBLE)
    capacity: Mapped[int] = mapped_column(default=2)
    rent_per_bed: Mapped[Decimal] = mapped_column(Numeric(10, 2))
    is_hall: Mapped[bool] = mapped_column(default=False)
    has_ac: Mapped[bool] = mapped_column(default=False)
    has_attached_bathroom: Mapped[bool] = mapped_column(default=False)
    meter_number: Mapped[str | None] = mapped_column(String(50))
    description: Mapped[str | None] = mapped_column(Text)
    is_active: Mapped[bool] = mapped_column(default=True)

    branch: Mapped[Branch] = relationship(back_populates="rooms")
    beds: Mapped[list[Bed]] = relationship(
        back_populates="room", cascade="all, delete-orphan", order_by="Bed.bed_label"
    )
    shared_areas: Mapped[list[SharedArea]] = relationship(
        secondary=shared_area_rooms, back_populates="rooms", order_by="SharedArea.name"
    )

    @property
    def branch_name(self) -> str:
        return self.branch.name

    @property
    def occupied_beds(self) -> int:
        return sum(1 for bed in self.beds if bed.status == BedStatus.OCCUPIED)

    @property
    def available_beds(self) -> int:
        return sum(1 for bed in self.beds if bed.status == BedStatus.AVAILABLE)

    @property
    def place_label(self) -> str:
        if self.is_hall and "hall" not in self.room_number.lower():
            return f"Hall {self.room_number}"
        if self.is_hall:
            return self.room_number
        return f"Room {self.room_number}"

    @property
    def bathroom_partner(self) -> str | None:
        """The room or hall this space shares a bathroom with, when one is linked."""
        for area in self.shared_areas:
            partner = next((other for other in area.rooms if other.id != self.id), None)
            if partner:
                return partner.place_label
        return None


class Bed(TimestampMixin, Base):
    __tablename__ = "beds"
    __table_args__ = (UniqueConstraint("room_id", "bed_label", name="uq_beds_room_label"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    room_id: Mapped[int] = mapped_column(ForeignKey("rooms.id", ondelete="CASCADE"), index=True)
    bed_label: Mapped[str] = mapped_column(String(10))
    status: Mapped[BedStatus] = mapped_column(enum_column(BedStatus), default=BedStatus.AVAILABLE)

    room: Mapped[Room] = relationship(back_populates="beds")
    tenant: Mapped[Tenant | None] = relationship(back_populates="bed", uselist=False)

    @property
    def room_number(self) -> str:
        return self.room.room_number

    @property
    def is_hall(self) -> bool:
        return self.room.is_hall

    @property
    def branch_id(self) -> int:
        return self.room.branch_id

    @property
    def rent_per_bed(self) -> Decimal:
        return self.room.rent_per_bed

    @property
    def tenant_name(self) -> str | None:
        if self.tenant and self.tenant.status != TenantStatus.VACATED:
            return self.tenant.full_name
        return None
