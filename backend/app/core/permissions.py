from enum import Enum

from app.models.enums import UserRole


class Permission(str, Enum):
    BRANCH_READ = "branch:read"
    BRANCH_WRITE = "branch:write"
    ROOM_READ = "room:read"
    ROOM_WRITE = "room:write"
    TENANT_READ = "tenant:read"
    TENANT_WRITE = "tenant:write"
    VEHICLE_READ = "vehicle:read"
    VEHICLE_WRITE = "vehicle:write"
    BILLING_READ = "billing:read"
    BILLING_WRITE = "billing:write"
    ELECTRICITY_WRITE = "electricity:write"
    COMPLAINT_READ = "complaint:read"
    COMPLAINT_CREATE = "complaint:create"
    COMPLAINT_MANAGE = "complaint:manage"
    NOTICE_READ = "notice:read"
    NOTICE_WRITE = "notice:write"
    DASHBOARD_READ = "dashboard:read"
    REPORT_READ = "report:read"
    USER_MANAGE = "user:manage"
    DOCUMENT_READ = "document:read"
    DOCUMENT_WRITE = "document:write"
    APPLICATION_REVIEW = "application:review"


ROLE_PERMISSIONS: dict[UserRole, set[Permission]] = {
    UserRole.ADMIN: set(Permission),
    # Managers run day-to-day operations of their assigned branch only.
    UserRole.MANAGER: set(Permission) - {Permission.BRANCH_WRITE, Permission.USER_MANAGE},
    UserRole.TENANT: {
        Permission.COMPLAINT_READ,
        Permission.COMPLAINT_CREATE,
        Permission.NOTICE_READ,
    },
}


def has_permissions(role: UserRole, *permissions: Permission) -> bool:
    return set(permissions).issubset(ROLE_PERMISSIONS.get(role, set()))
