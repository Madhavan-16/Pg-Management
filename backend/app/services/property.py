import string

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.exceptions import BusinessRuleError
from app.models import Bed, Branch, Room, Tenant
from app.models.enums import BedStatus, RoomType, TenantStatus


def bed_label(index: int) -> str:
    """0 -> A, 25 -> Z, 26 -> AA ..."""
    letters = string.ascii_uppercase
    label = ""
    index += 1
    while index:
        index, rem = divmod(index - 1, 26)
        label = letters[rem] + label
    return label


def sync_room_beds(room: Room, capacity: int) -> None:
    """Grow or shrink the beds of a room to match its capacity."""
    current = len(room.beds)
    if capacity > current:
        existing = {bed.bed_label for bed in room.beds}
        index = 0
        while len(room.beds) < capacity:
            label = bed_label(index)
            if label not in existing:
                room.beds.append(Bed(bed_label=label, status=BedStatus.AVAILABLE))
                existing.add(label)
            index += 1
    elif capacity < current:
        removable = [bed for bed in reversed(room.beds) if bed.status != BedStatus.OCCUPIED]
        to_remove = current - capacity
        if len(removable) < to_remove:
            raise BusinessRuleError("Cannot reduce capacity below the number of occupied beds")
        for bed in removable[:to_remove]:
            room.beds.remove(bed)
    room.capacity = capacity
    room.room_type = RoomType.for_capacity(capacity)


def branch_stats(db: Session, branch_ids: list[int]) -> dict[int, dict[str, int]]:
    stats = {
        bid: {"total_rooms": 0, "total_beds": 0, "occupied_beds": 0, "active_tenants": 0} for bid in branch_ids
    }
    if not branch_ids:
        return stats

    for bid, count in db.execute(
        select(Room.branch_id, func.count(Room.id)).where(Room.branch_id.in_(branch_ids)).group_by(Room.branch_id)
    ):
        stats[bid]["total_rooms"] = count

    for bid, status, count in db.execute(
        select(Room.branch_id, Bed.status, func.count(Bed.id))
        .join(Room, Room.id == Bed.room_id)
        .where(Room.branch_id.in_(branch_ids))
        .group_by(Room.branch_id, Bed.status)
    ):
        stats[bid]["total_beds"] += count
        if status == BedStatus.OCCUPIED:
            stats[bid]["occupied_beds"] += count

    for bid, count in db.execute(
        select(Tenant.branch_id, func.count(Tenant.id))
        .where(Tenant.branch_id.in_(branch_ids), Tenant.status != TenantStatus.VACATED)
        .group_by(Tenant.branch_id)
    ):
        stats[bid]["active_tenants"] = count
    return stats


def attach_branch_stats(db: Session, branches: list[Branch]) -> list[dict]:
    stats = branch_stats(db, [b.id for b in branches])
    from app.schemas.property import BranchOut

    return [BranchOut.model_validate(b).model_copy(update=stats[b.id]) for b in branches]


def room_occupant_count(db: Session, room_id: int) -> int:
    return (
        db.scalar(
            select(func.count(Tenant.id))
            .join(Bed, Bed.id == Tenant.bed_id)
            .where(Bed.room_id == room_id, Tenant.status != TenantStatus.VACATED)
        )
        or 0
    )
