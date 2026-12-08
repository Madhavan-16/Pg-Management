from datetime import date, datetime

from pydantic import BaseModel, EmailStr, Field, field_validator

from app.models.enums import Gender, TenantStatus, VehicleType
from app.schemas.common import Money, ORMModel


class TenantProfileFields(BaseModel):
    gender: Gender | None = None
    date_of_birth: date | None = None
    occupation: str | None = Field(default=None, max_length=100)
    organization: str | None = Field(default=None, max_length=150)
    id_proof_type: str | None = Field(default=None, max_length=50)
    id_proof_number: str | None = Field(default=None, max_length=50)
    permanent_address: str | None = Field(default=None, max_length=500)
    emergency_contact_name: str | None = Field(default=None, max_length=150)
    emergency_contact_phone: str | None = Field(default=None, max_length=20)
    notes: str | None = None


class TenantCreate(TenantProfileFields):
    full_name: str = Field(min_length=2, max_length=150)
    email: EmailStr
    phone: str = Field(min_length=7, max_length=20)
    password: str | None = Field(
        default=None, min_length=8, max_length=128, description="Defaults to the phone number if omitted"
    )
    branch_id: int
    bed_id: int | None = None
    check_in_date: date
    monthly_rent: Money | None = Field(default=None, description="Defaults to the room's rent per bed")
    security_deposit: Money = 0


class TenantUpdate(TenantProfileFields):
    full_name: str | None = Field(default=None, min_length=2, max_length=150)
    phone: str | None = Field(default=None, min_length=7, max_length=20)
    check_in_date: date | None = None
    monthly_rent: Money | None = None
    security_deposit: Money | None = None
    status: TenantStatus | None = None
    notice_date: date | None = None

    @field_validator("status")
    @classmethod
    def no_direct_vacate(cls, value):
        if value == TenantStatus.VACATED:
            raise ValueError("Use the vacate endpoint to check a tenant out")
        return value


class TenantTransfer(BaseModel):
    bed_id: int
    monthly_rent: Money | None = None


class TenantVacate(BaseModel):
    check_out_date: date
    notes: str | None = None


class TenantOut(ORMModel, TenantProfileFields):
    id: int
    user_id: int
    full_name: str
    email: str
    phone: str | None
    username: str | None = None
    branch_id: int
    branch_name: str
    bed_id: int | None
    room_id: int | None
    room_number: str | None
    bed_label: str | None
    check_in_date: date
    notice_date: date | None
    check_out_date: date | None
    monthly_rent: float
    security_deposit: float
    status: TenantStatus
    created_at: datetime


class VehicleBase(BaseModel):
    vehicle_type: VehicleType
    registration_number: str = Field(min_length=4, max_length=20)
    make_model: str | None = Field(default=None, max_length=100)
    color: str | None = Field(default=None, max_length=30)
    parking_slot: str | None = Field(default=None, max_length=20)
    monthly_fee: Money | None = Field(default=None, description="Defaults to the branch parking fee")
    is_active: bool = True

    @field_validator("registration_number")
    @classmethod
    def normalize_registration(cls, value: str) -> str:
        return value.replace(" ", "").replace("-", "").upper()


class VehicleCreate(VehicleBase):
    tenant_id: int


class VehicleUpdate(BaseModel):
    vehicle_type: VehicleType | None = None
    registration_number: str | None = Field(default=None, min_length=4, max_length=20)
    make_model: str | None = None
    color: str | None = None
    parking_slot: str | None = None
    monthly_fee: Money | None = None
    is_active: bool | None = None

    @field_validator("registration_number")
    @classmethod
    def normalize_registration(cls, value: str | None) -> str | None:
        return value.replace(" ", "").replace("-", "").upper() if value else value


class VehicleOut(ORMModel):
    id: int
    tenant_id: int
    tenant_name: str
    branch_id: int
    branch_name: str
    vehicle_type: VehicleType
    registration_number: str
    make_model: str | None
    color: str | None
    parking_slot: str | None
    monthly_fee: float
    is_active: bool
    created_at: datetime
