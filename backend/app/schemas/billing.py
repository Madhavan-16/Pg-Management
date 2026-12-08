from datetime import date, datetime

from pydantic import BaseModel, Field, model_validator

from app.models.enums import InvoiceStatus, PaymentMethod
from app.schemas.common import Money, MonthDate, ORMModel


class ElectricityBillCreate(BaseModel):
    room_id: int | None = Field(default=None, description="Room meter. Give either room_id or shared_area_id")
    shared_area_id: int | None = Field(default=None, description="Meter of a shared area such as a common bathroom")
    billing_month: MonthDate
    previous_reading: float | None = Field(
        default=None, ge=0, description="Defaults to the last recorded reading for the meter"
    )
    current_reading: float = Field(ge=0)
    rate_per_unit: Money | None = Field(default=None, description="Defaults to the branch electricity rate")
    notes: str | None = None

    @model_validator(mode="after")
    def _one_meter(self):
        if (self.room_id is None) == (self.shared_area_id is None):
            raise ValueError("Choose either a room or a shared area")
        return self


class ElectricityBillOut(ORMModel):
    id: int
    room_id: int | None
    room_number: str | None
    shared_area_id: int | None
    shared_area_name: str | None
    meter_label: str
    branch_id: int
    branch_name: str
    billing_month: date
    previous_reading: float
    current_reading: float
    units_consumed: float
    rate_per_unit: float
    total_amount: float
    occupant_count: int
    per_tenant_amount: float
    notes: str | None
    created_at: datetime


class LastReadingOut(BaseModel):
    room_id: int | None = None
    shared_area_id: int | None = None
    last_reading: float
    last_billing_month: date | None
    rate_per_unit: float


class InvoiceGenerateRequest(BaseModel):
    branch_id: int
    billing_month: MonthDate
    due_day: int | None = Field(default=None, ge=1, le=28)


class InvoiceGenerateResult(BaseModel):
    created: int
    updated: int = 0
    skipped: int
    invoice_ids: list[int]


class InvoiceCreate(BaseModel):
    tenant_id: int
    billing_month: MonthDate
    due_date: date | None = None
    other_charges: Money = 0
    discount: Money = 0
    notes: str | None = None


class InvoiceUpdate(BaseModel):
    other_charges: Money | None = None
    discount: Money | None = None
    due_date: date | None = None
    notes: str | None = None
    cancel: bool | None = None


class PaymentCreate(BaseModel):
    amount: float = Field(gt=0)
    method: PaymentMethod
    reference: str | None = Field(default=None, max_length=100)
    paid_on: date | None = None
    notes: str | None = None


class PaymentOut(ORMModel):
    id: int
    invoice_id: int
    invoice_number: str
    tenant_id: int
    tenant_name: str
    branch_id: int
    amount: float
    method: PaymentMethod
    reference: str | None
    paid_on: date
    notes: str | None
    created_at: datetime


class InvoiceOut(ORMModel):
    id: int
    invoice_number: str
    tenant_id: int
    tenant_name: str
    room_number: str | None
    branch_id: int
    branch_name: str
    billing_month: date
    rent_amount: float
    electricity_amount: float
    parking_amount: float
    other_charges: float
    discount: float
    total_amount: float
    paid_amount: float
    balance: float
    due_date: date
    status: InvoiceStatus
    notes: str | None
    created_at: datetime


class InvoiceDetail(InvoiceOut):
    payments: list[PaymentOut] = []
