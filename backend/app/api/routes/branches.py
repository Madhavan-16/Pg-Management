from typing import Annotated

from fastapi import APIRouter, Depends, status
from sqlalchemy import func, select

from app.api.deps import DbSession, ensure_branch_access, require_permissions, scope_to_branches
from app.core.exceptions import BusinessRuleError, ConflictError
from app.core.permissions import Permission
from app.models import Branch, Room, Tenant, User
from app.schemas.common import Message
from app.schemas.property import BranchCreate, BranchOut, BranchUpdate
from app.services.common import get_or_404, money
from app.services.property import attach_branch_stats

router = APIRouter(prefix="/branches", tags=["Branches"])
Reader = Annotated[User, Depends(require_permissions(Permission.BRANCH_READ))]
Writer = Annotated[User, Depends(require_permissions(Permission.BRANCH_WRITE))]

MONEY_FIELDS = {"electricity_rate", "parking_fee_two_wheeler", "parking_fee_four_wheeler"}


def _check_unique(db, name: str | None, code: str | None, exclude_id: int | None = None):
    for column, value in ((Branch.name, name), (Branch.code, code)):
        if value is None:
            continue
        stmt = select(Branch.id).where(func.lower(column) == value.lower())
        if exclude_id:
            stmt = stmt.where(Branch.id != exclude_id)
        if db.scalar(stmt):
            raise ConflictError(f"A branch with this {column.key} already exists")


@router.get("", response_model=list[BranchOut])
def list_branches(db: DbSession, user: Reader, include_inactive: bool = True):
    stmt = scope_to_branches(select(Branch).order_by(Branch.name), Branch.id, user)
    if not include_inactive:
        stmt = stmt.where(Branch.is_active.is_(True))
    return attach_branch_stats(db, list(db.scalars(stmt).all()))


@router.post("", response_model=BranchOut, status_code=status.HTTP_201_CREATED)
def create_branch(data: BranchCreate, db: DbSession, _: Writer):
    _check_unique(db, data.name, data.code)
    values = data.model_dump()
    values["code"] = values["code"].upper()
    for field in MONEY_FIELDS:
        values[field] = money(values[field])
    branch = Branch(**values)
    db.add(branch)
    db.commit()
    db.refresh(branch)
    return attach_branch_stats(db, [branch])[0]


@router.get("/{branch_id}", response_model=BranchOut)
def get_branch(branch_id: int, db: DbSession, user: Reader):
    ensure_branch_access(user, branch_id)
    return attach_branch_stats(db, [get_or_404(db, Branch, branch_id)])[0]


@router.patch("/{branch_id}", response_model=BranchOut)
def update_branch(branch_id: int, data: BranchUpdate, db: DbSession, _: Writer):
    branch = get_or_404(db, Branch, branch_id)
    changes = data.model_dump(exclude_unset=True)
    _check_unique(db, changes.get("name"), changes.get("code"), exclude_id=branch_id)
    for field, value in changes.items():
        if field in MONEY_FIELDS and value is not None:
            value = money(value)
        if field == "code" and value:
            value = value.upper()
        setattr(branch, field, value)
    db.commit()
    db.refresh(branch)
    return attach_branch_stats(db, [branch])[0]


@router.delete("/{branch_id}", response_model=Message)
def delete_branch(branch_id: int, db: DbSession, _: Writer):
    branch = get_or_404(db, Branch, branch_id)
    if db.scalar(select(func.count(Tenant.id)).where(Tenant.branch_id == branch_id)):
        raise BusinessRuleError("Branch has tenant records; deactivate it instead of deleting")
    if db.scalar(select(func.count(Room.id)).where(Room.branch_id == branch_id)):
        raise BusinessRuleError("Remove all rooms before deleting the branch")
    db.delete(branch)
    db.commit()
    return Message(message="Branch deleted")
