from datetime import datetime

from pydantic import BaseModel, EmailStr, Field

from app.models.enums import UserRole
from app.schemas.common import ORMModel


class LoginRequest(BaseModel):
    username: str = Field(description="Username, email address or phone number")
    password: str


class RefreshRequest(BaseModel):
    refresh_token: str


class ChangePasswordRequest(BaseModel):
    current_password: str
    new_password: str = Field(min_length=8, max_length=128)


class PushTokenRequest(BaseModel):
    token: str = Field(min_length=10, max_length=255)


class UserOut(ORMModel):
    id: int
    email: str
    phone: str | None
    username: str | None = None
    full_name: str
    role: UserRole
    is_active: bool
    branch_id: int | None
    branch_name: str | None = None
    tenant_id: int | None = None
    last_login_at: datetime | None = None
    created_at: datetime


class TokenResponse(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str = "bearer"
    user: UserOut


class UserCreate(BaseModel):
    email: EmailStr
    phone: str | None = Field(default=None, max_length=20)
    full_name: str = Field(min_length=2, max_length=150)
    password: str = Field(min_length=8, max_length=128)
    role: UserRole = UserRole.MANAGER
    branch_id: int | None = None


class UserUpdate(BaseModel):
    phone: str | None = Field(default=None, max_length=20)
    full_name: str | None = Field(default=None, min_length=2, max_length=150)
    role: UserRole | None = None
    branch_id: int | None = None
    is_active: bool | None = None


class ResetPasswordRequest(BaseModel):
    new_password: str = Field(min_length=8, max_length=128)
