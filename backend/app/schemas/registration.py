import re
from datetime import date, datetime

from pydantic import BaseModel, EmailStr, Field, field_validator

from app.models.enums import ApplicationStatus, DocumentType, Gender
from app.schemas.common import Money, ORMModel
from app.schemas.documents import DocumentOut

USERNAME_PATTERN = re.compile(r"^[a-z0-9](?:[a-z0-9._]{1,28})[a-z0-9]$")
PHONE_PATTERN = re.compile(r"^\+?[0-9]{10,15}$")


def normalize_username(value: str) -> str:
    value = value.strip().lower()
    if not USERNAME_PATTERN.fullmatch(value):
        raise ValueError(
            "Username must be 3-30 characters: letters, numbers, dots or underscores, "
            "starting and ending with a letter or number"
        )
    if value.isdigit():
        raise ValueError("Username cannot be only numbers")
    return value


class SignupRequest(BaseModel):
    """Submitted as multipart form fields together with the ID proof files."""

    full_name: str = Field(min_length=2, max_length=150)
    email: EmailStr
    phone: str = Field(min_length=10, max_length=16)
    username: str = Field(min_length=3, max_length=30)
    password: str = Field(min_length=8, max_length=128)
    branch_id: int
    gender: Gender | None = None
    date_of_birth: date | None = None
    occupation: str | None = Field(default=None, max_length=100)
    organization: str | None = Field(default=None, max_length=150)
    id_proof_type: DocumentType
    id_proof_number: str = Field(min_length=4, max_length=50)
    permanent_address: str = Field(min_length=5, max_length=500)
    emergency_contact_name: str | None = Field(default=None, max_length=150)
    emergency_contact_phone: str | None = Field(default=None, max_length=20)
    preferred_check_in_date: date | None = None
    message: str | None = Field(default=None, max_length=1000)
    consent: bool = Field(description="Consent to store identity documents for verification")

    @field_validator("username")
    @classmethod
    def check_username(cls, value: str) -> str:
        return normalize_username(value)

    @field_validator("phone")
    @classmethod
    def check_phone(cls, value: str) -> str:
        value = value.replace(" ", "").replace("-", "")
        if not PHONE_PATTERN.fullmatch(value):
            raise ValueError("Enter a valid phone number (10-15 digits)")
        return value

    @field_validator("password")
    @classmethod
    def check_password(cls, value: str) -> str:
        if not (re.search(r"[A-Za-z]", value) and re.search(r"[0-9]", value)):
            raise ValueError("Password must contain at least one letter and one number")
        return value

    @field_validator("date_of_birth")
    @classmethod
    def check_age(cls, value: date | None) -> date | None:
        if value and (date.today() - value).days < 16 * 365:
            raise ValueError("Applicants must be at least 16 years old")
        return value

    @field_validator("consent")
    @classmethod
    def require_consent(cls, value: bool) -> bool:
        if not value:
            raise ValueError("You must consent to identity verification to register")
        return value

    @field_validator(
        "occupation", "organization", "emergency_contact_name", "emergency_contact_phone", "message", mode="before"
    )
    @classmethod
    def blank_to_none(cls, value):
        return value or None

    @field_validator("gender", "date_of_birth", "preferred_check_in_date", mode="before")
    @classmethod
    def blank_choice_to_none(cls, value):
        return value or None


class SignupResponse(BaseModel):
    application_id: int
    status: ApplicationStatus
    message: str


class PublicBranch(ORMModel):
    id: int
    name: str
    address: str
    city: str


class UsernameAvailability(BaseModel):
    username: str
    available: bool
    reason: str | None = None


class ApplicationOut(ORMModel):
    id: int
    user_id: int
    full_name: str
    email: str
    phone: str | None
    username: str | None
    branch_id: int
    branch_name: str
    status: ApplicationStatus
    gender: Gender | None
    date_of_birth: date | None
    occupation: str | None
    organization: str | None
    id_proof_type: str | None
    id_proof_number: str | None
    permanent_address: str | None
    emergency_contact_name: str | None
    emergency_contact_phone: str | None
    preferred_check_in_date: date | None
    message: str | None
    consent_at: datetime
    reviewed_by_name: str | None
    reviewed_at: datetime | None
    review_notes: str | None
    tenant_id: int | None
    created_at: datetime


class ApplicationDetail(ApplicationOut):
    documents: list[DocumentOut] = []


class ApplicationApprove(BaseModel):
    branch_id: int | None = Field(default=None, description="Defaults to the branch the applicant chose")
    bed_id: int | None = None
    check_in_date: date
    monthly_rent: Money | None = Field(default=None, description="Defaults to the bed's rent")
    security_deposit: Money = 0
    notes: str | None = None


class ApplicationReject(BaseModel):
    reason: str = Field(min_length=3, max_length=500)


class PendingCount(BaseModel):
    pending: int
