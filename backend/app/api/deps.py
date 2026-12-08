from typing import Annotated

from fastapi import Depends
from fastapi.security import OAuth2PasswordBearer
from sqlalchemy import Select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.exceptions import AuthenticationError, NotFoundError, PermissionDeniedError
from app.core.permissions import Permission, has_permissions
from app.core.security import ACCESS_TOKEN, decode_token
from app.db.session import get_db
from app.models import Tenant, User
from app.models.enums import UserRole

oauth2_scheme = OAuth2PasswordBearer(tokenUrl=f"{settings.API_V1_PREFIX}/auth/token")

DbSession = Annotated[Session, Depends(get_db)]


def get_current_user(db: DbSession, token: Annotated[str, Depends(oauth2_scheme)]) -> User:
    payload = decode_token(token, ACCESS_TOKEN)
    try:
        user_id = int(payload["sub"])
    except (KeyError, ValueError) as exc:
        raise AuthenticationError("Invalid authentication token") from exc
    user = db.get(User, user_id)
    if user is None or not user.is_active:
        raise AuthenticationError("User not found or inactive")
    return user


CurrentUser = Annotated[User, Depends(get_current_user)]


def require_permissions(*permissions: Permission):
    def dependency(user: CurrentUser) -> User:
        if not has_permissions(user.role, *permissions):
            raise PermissionDeniedError("You do not have permission to perform this action")
        return user

    return dependency


def require_roles(*roles: UserRole):
    def dependency(user: CurrentUser) -> User:
        if user.role not in roles:
            raise PermissionDeniedError("This action is not available for your role")
        return user

    return dependency


def get_current_tenant(user: Annotated[User, Depends(require_roles(UserRole.TENANT))]) -> Tenant:
    if user.tenant_profile is None:
        raise NotFoundError("Tenant profile not found for this account")
    return user.tenant_profile


CurrentTenant = Annotated[Tenant, Depends(get_current_tenant)]


def allowed_branch_ids(user: User) -> list[int] | None:
    """Branches a user may access. ``None`` means unrestricted (admin)."""
    if user.role == UserRole.ADMIN:
        return None
    if user.role == UserRole.MANAGER:
        return [user.branch_id] if user.branch_id else []
    if user.tenant_profile:
        return [user.tenant_profile.branch_id]
    return []


def scope_to_branches(stmt: Select, column, user: User) -> Select:
    branch_ids = allowed_branch_ids(user)
    if branch_ids is None:
        return stmt
    return stmt.where(column.in_(branch_ids))


def ensure_branch_access(user: User, branch_id: int) -> None:
    branch_ids = allowed_branch_ids(user)
    if branch_ids is not None and branch_id not in branch_ids:
        raise PermissionDeniedError("You do not have access to this branch")
