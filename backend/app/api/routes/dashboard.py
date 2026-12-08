from typing import Annotated

from fastapi import APIRouter, Depends

from app.api.deps import DbSession, allowed_branch_ids, ensure_branch_access, require_permissions
from app.core.permissions import Permission
from app.models import User
from app.schemas.dashboard import AdminDashboard
from app.services import analytics
from app.services.billing import mark_overdue_invoices

router = APIRouter(prefix="/dashboard", tags=["Dashboard"])
Reader = Annotated[User, Depends(require_permissions(Permission.DASHBOARD_READ))]


@router.get("", response_model=AdminDashboard)
def get_dashboard(db: DbSession, user: Reader, branch_id: int | None = None):
    mark_overdue_invoices(db)
    branch_ids = allowed_branch_ids(user)
    if branch_id:
        ensure_branch_access(user, branch_id)
        branch_ids = [branch_id]
    return analytics.admin_dashboard(db, branch_ids)
