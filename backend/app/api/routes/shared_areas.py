from typing import Annotated

from fastapi import APIRouter, Depends, status
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.api.deps import DbSession, ensure_branch_access, require_permissions, scope_to_branches
from app.core.exceptions import BusinessRuleError, ConflictError
from app.core.permissions import Permission
from app.models import Bed, Branch, Room, SharedArea, User
from app.models.property import shared_area_rooms
from app.schemas.common import Message
from app.schemas.shared_area import SharedAreaCreate, SharedAreaOut, SharedAreaUpdate
from app.services.common import get_or_404

router = APIRouter(prefix="/shared-areas", tags=["Rooms & Beds"])
Reader = Annotated[User, Depends(require_permissions(Permission.ROOM_READ))]
Writer = Annotated[User, Depends(require_permissions(Permission.ROOM_WRITE))]


def _rooms_in_branch(db: Session, branch_id: int, room_ids: list[int], exclude_area_id: int | None = None) -> list[Room]:
    rooms = list(db.scalars(select(Room).where(Room.id.in_(room_ids))).all())
    if len(rooms) != len(room_ids):
        raise BusinessRuleError("One or more rooms were not found")
    if any(room.branch_id != branch_id for room in rooms):
        raise BusinessRuleError("The room and the hall must belong to the same branch")
    halls = [room for room in rooms if room.is_hall]
    bedrooms = [room for room in rooms if not room.is_hall]
    if len(halls) != 1 or len(bedrooms) != 1:
        raise BusinessRuleError("Link one room with one hall. Mark the hall when you add it")
    if halls[0].floor != bedrooms[0].floor:
        raise BusinessRuleError("The room and the hall must be on the same floor")
    taken = select(shared_area_rooms.c.room_id).where(shared_area_rooms.c.room_id.in_(room_ids))
    if exclude_area_id is not None:
        taken = taken.where(shared_area_rooms.c.shared_area_id != exclude_area_id)
    already = set(db.scalars(taken).all())
    if already:
        labels = [room.place_label for room in rooms if room.id in already]
        joined = " and ".join(labels)
        verb = "is" if len(labels) == 1 else "are"
        raise BusinessRuleError(f"{joined} {verb} already linked to a shared bathroom")
    return rooms


def _name_taken(db: Session, branch_id: int, name: str, exclude_id: int | None = None) -> bool:
    stmt = select(SharedArea.id).where(SharedArea.branch_id == branch_id, SharedArea.name == name)
    if exclude_id:
        stmt = stmt.where(SharedArea.id != exclude_id)
    return db.scalar(stmt) is not None


@router.get("", response_model=list[SharedAreaOut])
def list_shared_areas(db: DbSession, user: Reader, branch_id: int | None = None):
    stmt = (
        select(SharedArea)
        .options(selectinload(SharedArea.rooms).selectinload(Room.beds).selectinload(Bed.tenant))
        .options(selectinload(SharedArea.branch))
        .order_by(SharedArea.branch_id, SharedArea.name)
    )
    stmt = scope_to_branches(stmt, SharedArea.branch_id, user)
    if branch_id:
        stmt = stmt.where(SharedArea.branch_id == branch_id)
    return db.scalars(stmt).all()


@router.post("", response_model=SharedAreaOut, status_code=status.HTTP_201_CREATED)
def create_shared_area(data: SharedAreaCreate, db: DbSession, user: Writer):
    get_or_404(db, Branch, data.branch_id)
    ensure_branch_access(user, data.branch_id)
    name = data.name.strip()
    if _name_taken(db, data.branch_id, name):
        raise ConflictError("A shared area with this name already exists in the branch")
    area = SharedArea(**data.model_dump(exclude={"room_ids", "name"}), name=name)
    area.rooms = _rooms_in_branch(db, data.branch_id, data.room_ids)
    db.add(area)
    db.commit()
    db.refresh(area)
    return area


@router.get("/{area_id}", response_model=SharedAreaOut)
def get_shared_area(area_id: int, db: DbSession, user: Reader):
    area = get_or_404(db, SharedArea, area_id, "Shared area")
    ensure_branch_access(user, area.branch_id)
    return area


@router.patch("/{area_id}", response_model=SharedAreaOut)
def update_shared_area(area_id: int, data: SharedAreaUpdate, db: DbSession, user: Writer):
    area = get_or_404(db, SharedArea, area_id, "Shared area")
    ensure_branch_access(user, area.branch_id)
    changes = data.model_dump(exclude_unset=True)
    if "name" in changes:
        changes["name"] = changes["name"].strip()
        if _name_taken(db, area.branch_id, changes["name"], area.id):
            raise ConflictError("A shared area with this name already exists in the branch")
    room_ids = changes.pop("room_ids", None)
    if room_ids is not None:
        area.rooms = _rooms_in_branch(db, area.branch_id, room_ids, exclude_area_id=area.id)
    for field, value in changes.items():
        setattr(area, field, value)
    db.commit()
    db.refresh(area)
    return area


@router.delete("/{area_id}", response_model=Message)
def delete_shared_area(area_id: int, db: DbSession, user: Writer):
    area = get_or_404(db, SharedArea, area_id, "Shared area")
    ensure_branch_access(user, area.branch_id)
    db.delete(area)
    db.commit()
    return Message(message="Shared area deleted")
