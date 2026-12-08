import csv
import io
from datetime import date
from enum import Enum
from typing import Annotated, Any

from fastapi import APIRouter, Depends, Query
from fastapi.responses import StreamingResponse
from pydantic import BaseModel

from app.api.deps import DbSession, allowed_branch_ids, ensure_branch_access, require_permissions
from app.core.permissions import Permission
from app.models import User
from app.models.enums import TenantStatus
from app.schemas.common import MonthDate
from app.services import analytics
from app.services.billing import mark_overdue_invoices

router = APIRouter(prefix="/reports", tags=["Reports"])
Reader = Annotated[User, Depends(require_permissions(Permission.REPORT_READ))]


class ReportFormat(str, Enum):
    JSON = "json"
    CSV = "csv"


class ReportOut(BaseModel):
    title: str
    columns: list[str]
    rows: list[dict[str, Any]]
    summary: dict[str, Any]


def _branch_scope(user: User, branch_id: int | None) -> list[int] | None:
    if branch_id:
        ensure_branch_access(user, branch_id)
        return [branch_id]
    return allowed_branch_ids(user)


def _respond(report: dict, fmt: ReportFormat, filename: str):
    if fmt == ReportFormat.JSON:
        return report
    buffer = io.StringIO()
    writer = csv.DictWriter(buffer, fieldnames=report["columns"], extrasaction="ignore")
    writer.writeheader()
    writer.writerows(report["rows"])
    buffer.seek(0)
    return StreamingResponse(
        iter([buffer.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="{filename}.csv"'},
    )


def _current_month() -> date:
    return date.today().replace(day=1)


@router.get("/occupancy", response_model=ReportOut)
def occupancy(db: DbSession, user: Reader, branch_id: int | None = None, format: ReportFormat = ReportFormat.JSON):
    return _respond(analytics.occupancy_report(db, _branch_scope(user, branch_id)), format, "occupancy")


@router.get("/collection", response_model=ReportOut)
def collection(
    db: DbSession,
    user: Reader,
    month: Annotated[MonthDate | None, Query(description="YYYY-MM, defaults to current month")] = None,
    branch_id: int | None = None,
    format: ReportFormat = ReportFormat.JSON,
):
    month = month or _current_month()
    report = analytics.collection_report(db, _branch_scope(user, branch_id), month)
    return _respond(report, format, f"collection-{month:%Y-%m}")


@router.get("/dues", response_model=ReportOut)
def dues(db: DbSession, user: Reader, branch_id: int | None = None, format: ReportFormat = ReportFormat.JSON):
    mark_overdue_invoices(db)
    return _respond(analytics.dues_report(db, _branch_scope(user, branch_id)), format, "outstanding-dues")


@router.get("/electricity", response_model=ReportOut)
def electricity(
    db: DbSession,
    user: Reader,
    month: MonthDate | None = None,
    branch_id: int | None = None,
    format: ReportFormat = ReportFormat.JSON,
):
    month = month or _current_month()
    report = analytics.electricity_report(db, _branch_scope(user, branch_id), month)
    return _respond(report, format, f"electricity-{month:%Y-%m}")


@router.get("/tenants", response_model=ReportOut)
def tenants(
    db: DbSession,
    user: Reader,
    branch_id: int | None = None,
    status: TenantStatus | None = None,
    format: ReportFormat = ReportFormat.JSON,
):
    return _respond(analytics.tenant_report(db, _branch_scope(user, branch_id), status), format, "tenants")
