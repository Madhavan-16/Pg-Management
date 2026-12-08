from typing import Annotated

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy import or_, select

from app.api.deps import DbSession, require_permissions
from app.core.exceptions import BusinessRuleError, ConflictError
from app.core.permissions import Permission
from app.core.security import hash_password
from app.models import Branch, User
from app.models.enums import UserRole
from app.schemas.auth import ResetPasswordRequest, UserCreate, UserOut, UserUpdate
from app.schemas.common import Message
from app.services.common import get_or_404

router = APIRouter(prefix="/users", tags=["Users (Staff)"])
Admin = Annotated[User, Depends(require_permissions(Permission.USER_MANAGE))]


@router.get("", response_model=list[UserOut])
def list_users(
    db: DbSession,
    _: Admin,
    role: UserRole | None = None,
    search: Annotated[str | None, Query(max_length=100)] = None,
):
    stmt = select(User).where(User.role != UserRole.TENANT).order_by(User.full_name)
    if role:
        stmt = stmt.where(User.role == role)
    if search:
        like = f"%{search}%"
        stmt = stmt.where(or_(User.full_name.ilike(like), User.email.ilike(like), User.phone.ilike(like)))
    return db.scalars(stmt).all()


@router.post("", response_model=UserOut, status_code=status.HTTP_201_CREATED)
def create_user(data: UserCreate, db: DbSession, _: Admin):
    if data.role == UserRole.TENANT:
        raise BusinessRuleError("Use the tenant onboarding endpoint to create tenants")
    if data.role == UserRole.MANAGER and not data.branch_id:
        raise BusinessRuleError("Managers must be assigned to a branch")
    if data.branch_id:
        get_or_404(db, Branch, data.branch_id)
    identity = [User.email == data.email.lower()]
    if data.phone:
        identity.append(User.phone == data.phone)
    if db.scalar(select(User.id).where(or_(*identity))):
        raise ConflictError("A user with this email or phone already exists")
    user = User(
        email=data.email.lower(),
        phone=data.phone,
        full_name=data.full_name,
        hashed_password=hash_password(data.password),
        role=data.role,
        branch_id=data.branch_id if data.role == UserRole.MANAGER else None,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return user


@router.patch("/{user_id}", response_model=UserOut)
def update_user(user_id: int, data: UserUpdate, db: DbSession, admin: Admin):
    user = get_or_404(db, User, user_id)
    if user.role == UserRole.TENANT:
        raise BusinessRuleError("Tenant accounts are managed through the tenants endpoints")
    changes = data.model_dump(exclude_unset=True)
    if user.id == admin.id and (changes.get("is_active") is False or changes.get("role") not in (None, UserRole.ADMIN)):
        raise BusinessRuleError("You cannot deactivate or demote your own account")
    if changes.get("role") == UserRole.TENANT:
        raise BusinessRuleError("Staff accounts cannot be converted to tenants")
    if changes.get("branch_id"):
        get_or_404(db, Branch, changes["branch_id"])
    for field, value in changes.items():
        setattr(user, field, value)
    if user.role == UserRole.MANAGER and not user.branch_id:
        raise BusinessRuleError("Managers must be assigned to a branch")
    db.commit()
    db.refresh(user)
    return user


@router.post("/{user_id}/reset-password", response_model=Message)
def reset_password(user_id: int, data: ResetPasswordRequest, db: DbSession, _: Admin):
    user = get_or_404(db, User, user_id)
    user.hashed_password = hash_password(data.new_password)
    db.commit()
    return Message(message="Password reset successfully")
