from datetime import datetime

from pydantic import BaseModel, EmailStr, Field

from app.models.enums import BedStatus, RoomType
from app.schemas.common import Money, ORMModel


class BranchBase(BaseModel):
    name: str = Field(min_length=2, max_length=150)
    code: str = Field(min_length=2, max_length=20)
    address: str = Field(min_length=3, max_length=500)
    city: str = Field(min_length=2, max_length=100)
    state: str | None = None
    pincode: str | None = None
    phone: str | None = None
    email: EmailStr | None = None
    electricity_rate: Money = 8.0
    parking_fee_two_wheeler: Money = 0
    parking_fee_four_wheeler: Money = 0
    total_parking_slots: int = Field(default=0, ge=0)
    amenities: str | None = None
    is_active: bool = True


class BranchCreate(BranchBase):
    pass


class BranchUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=150)
    code: str | None = Field(default=None, min_length=2, max_length=20)
    address: str | None = None
    city: str | None = None
    state: str | None = None
    pincode: str | None = None
    phone: str | None = None
    email: EmailStr | None = None
    electricity_rate: Money | None = None
    parking_fee_two_wheeler: Money | None = None
    parking_fee_four_wheeler: Money | None = None
    total_parking_slots: int | None = Field(default=None, ge=0)
    amenities: str | None = None
    is_active: bool | None = None


class BranchOut(ORMModel, BranchBase):
    id: int
    created_at: datetime
    total_rooms: int = 0
    total_beds: int = 0
    occupied_beds: int = 0
    active_tenants: int = 0


class BedOut(ORMModel):
    id: int
    room_id: int
    bed_label: str
    status: BedStatus
    tenant_name: str | None = None


class AvailableBedOut(ORMModel):
    id: int
    room_id: int
    bed_label: str
    room_number: str
    branch_id: int
    is_hall: bool = False
    rent_per_bed: float


class BedUpdate(BaseModel):
    status: BedStatus


class RoomBase(BaseModel):
    room_number: str = Field(min_length=1, max_length=20)
    floor: int = Field(default=0, ge=0)
    capacity: int = Field(default=2, ge=1, le=20, description="Number of beds; also determines the sharing type")
    rent_per_bed: Money
    is_hall: bool = False
    has_ac: bool = False
    has_attached_bathroom: bool = False
    meter_number: str | None = None
    description: str | None = None
    is_active: bool = True


class RoomCreate(RoomBase):
    branch_id: int


class RoomUpdate(BaseModel):
    room_number: str | None = Field(default=None, min_length=1, max_length=20)
    floor: int | None = Field(default=None, ge=0)
    capacity: int | None = Field(default=None, ge=1, le=20)
    rent_per_bed: Money | None = None
    is_hall: bool | None = None
    has_ac: bool | None = None
    has_attached_bathroom: bool | None = None
    meter_number: str | None = None
    description: str | None = None
    is_active: bool | None = None


class SharedAreaBrief(ORMModel):
    id: int
    name: str


class RoomOut(ORMModel, RoomBase):
    id: int
    branch_id: int
    room_type: RoomType
    shared_areas: list[SharedAreaBrief] = []
    bathroom_partner: str | None = None
    branch_name: str
    occupied_beds: int
    available_beds: int
    beds: list[BedOut] = []
    created_at: datetime
