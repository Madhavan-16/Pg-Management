from typing import Annotated

from fastapi import APIRouter, Depends, status
from sqlalchemy import select
from sqlalchemy.orm import selectinload

from app.api.deps import DbSession, ensure_branch_access, require_permissions, scope_to_branches
from app.core.exceptions import BusinessRuleError, ConflictError
from app.core.permissions import Permission
from app.models import Bed, Branch, Room, SharedArea, User
from app.models.enums import BedStatus
from app.schemas.common import Message
from app.schemas.property import AvailableBedOut, BedOut, BedUpdate, RoomCreate, RoomOut, RoomUpdate
from app.services.common import get_or_404, money
from app.services.property import sync_room_beds

router = APIRouter(tags=["Rooms & Beds"])
Reader = Annotated[User, Depends(require_permissions(Permission.ROOM_READ))]
Writer = Annotated[User, Depends(require_permissions(Permission.ROOM_WRITE))]


def _room_number_taken(db, branch_id: int, room_number: str, exclude_id: int | None = None) -> bool:
    stmt = select(Room.id).where(Room.branch_id == branch_id, Room.room_number == room_number)
    if exclude_id:
        stmt = stmt.where(Room.id != exclude_id)
    return db.scalar(stmt) is not None


@router.get("/rooms", response_model=list[RoomOut])
def list_rooms(
    db: DbSession,
    user: Reader,
    branch_id: int | None = None,
    floor: int | None = None,
    only_available: bool = False,
):
    stmt = (
        select(Room)
        .options(
            selectinload(Room.beds).selectinload(Bed.tenant),
            selectinload(Room.branch),
            selectinload(Room.shared_areas).selectinload(SharedArea.rooms),
        )
        .order_by(Room.branch_id, Room.floor, Room.room_number)
    )
    stmt = scope_to_branches(stmt, Room.branch_id, user)
    if branch_id:
        stmt = stmt.where(Room.branch_id == branch_id)
    if floor is not None:
        stmt = stmt.where(Room.floor == floor)
    rooms = db.scalars(stmt).all()
    if only_available:
        rooms = [room for room in rooms if room.available_beds > 0]
    return rooms


@router.post("/rooms", response_model=RoomOut, status_code=status.HTTP_201_CREATED)
def create_room(data: RoomCreate, db: DbSession, user: Writer):
    get_or_404(db, Branch, data.branch_id)
    ensure_branch_access(user, data.branch_id)
    if _room_number_taken(db, data.branch_id, data.room_number):
        raise ConflictError("Room number already exists in this branch")
    room = Room(**data.model_dump(exclude={"capacity", "rent_per_bed"}), rent_per_bed=money(data.rent_per_bed))
    room.beds = []
    sync_room_beds(room, data.capacity)
    db.add(room)
    db.commit()
    db.refresh(room)
    return room


@router.get("/rooms/{room_id}", response_model=RoomOut)
def get_room(room_id: int, db: DbSession, user: Reader):
    room = get_or_404(db, Room, room_id)
    ensure_branch_access(user, room.branch_id)
    return room


@router.patch("/rooms/{room_id}", response_model=RoomOut)
def update_room(room_id: int, data: RoomUpdate, db: DbSession, user: Writer):
    room = get_or_404(db, Room, room_id)
    ensure_branch_access(user, room.branch_id)
    changes = data.model_dump(exclude_unset=True)
    if "room_number" in changes and _room_number_taken(db, room.branch_id, changes["room_number"], room.id):
        raise ConflictError("Room number already exists in this branch")
    if room.shared_areas and ({"is_hall", "floor"} & changes.keys()):
        new_hall = changes.get("is_hall", room.is_hall)
        new_floor = changes.get("floor", room.floor)
        for area in room.shared_areas:
            partner = next((other for other in area.rooms if other.id != room.id), None)
            if partner is None:
                continue
            if new_hall == partner.is_hall:
                kind = "hall" if new_hall else "room"
                raise BusinessRuleError(f"Unlink the shared bathroom before turning this into a {kind}")
            if new_floor != partner.floor:
                raise BusinessRuleError("Unlink the shared bathroom before moving this to another floor")
    capacity = changes.pop("capacity", None)
    if "rent_per_bed" in changes:
        changes["rent_per_bed"] = money(changes["rent_per_bed"])
    for field, value in changes.items():
        setattr(room, field, value)
    if capacity is not None:
        sync_room_beds(room, capacity)
    db.commit()
    db.refresh(room)
    return room


@router.delete("/rooms/{room_id}", response_model=Message)
def delete_room(room_id: int, db: DbSession, user: Writer):
    room = get_or_404(db, Room, room_id)
    ensure_branch_access(user, room.branch_id)
    if room.occupied_beds:
        raise BusinessRuleError("Cannot delete a room with occupied beds")
    if room.shared_areas:
        raise BusinessRuleError("Unlink the shared bathroom before deleting this room or hall")
    db.delete(room)
    db.commit()
    return Message(message="Room deleted")


@router.get("/beds/available", response_model=list[AvailableBedOut])
def available_beds(db: DbSession, user: Reader, branch_id: int | None = None):
    stmt = (
        select(Bed)
        .join(Room, Room.id == Bed.room_id)
        .options(selectinload(Bed.room))
        .where(Bed.status == BedStatus.AVAILABLE, Room.is_active.is_(True))
        .order_by(Room.room_number, Bed.bed_label)
    )
    stmt = scope_to_branches(stmt, Room.branch_id, user)
    if branch_id:
        stmt = stmt.where(Room.branch_id == branch_id)
    return db.scalars(stmt).all()


@router.patch("/beds/{bed_id}", response_model=BedOut)
def update_bed(bed_id: int, data: BedUpdate, db: DbSession, user: Writer):
    bed = get_or_404(db, Bed, bed_id)
    ensure_branch_access(user, bed.room.branch_id)
    if data.status == BedStatus.OCCUPIED or bed.status == BedStatus.OCCUPIED:
        raise BusinessRuleError("Occupancy is managed through tenant allocation")
    bed.status = data.status
    db.commit()
    db.refresh(bed)
    return bed
