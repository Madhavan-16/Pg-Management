from datetime import datetime

from pydantic import BaseModel, Field, field_validator

from app.schemas.common import ORMModel


def _unique_rooms(room_ids: list[int] | None) -> list[int] | None:
    if room_ids is None:
        return None
    unique = list(dict.fromkeys(room_ids))
    if len(unique) != 2:
        raise ValueError("Choose one room and the hall it shares a bathroom with")
    return unique


class SharedAreaCreate(BaseModel):
    branch_id: int
    name: str = Field(min_length=2, max_length=100, examples=["Bathroom - Room 101 & Hall"])
    meter_number: str | None = Field(default=None, max_length=50)
    room_ids: list[int]
    description: str | None = None
    is_active: bool = True

    _rooms = field_validator("room_ids")(_unique_rooms)


class SharedAreaUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=100)
    meter_number: str | None = Field(default=None, max_length=50)
    room_ids: list[int] | None = None
    description: str | None = None
    is_active: bool | None = None

    _rooms = field_validator("room_ids")(_unique_rooms)


class SharedAreaRoom(ORMModel):
    id: int
    room_number: str
    floor: int
    is_hall: bool
    occupied_beds: int


class SharedAreaOut(ORMModel):
    id: int
    branch_id: int
    branch_name: str
    name: str
    meter_number: str | None
    description: str | None
    is_active: bool
    room_ids: list[int]
    room_id: int | None = None
    hall_id: int | None = None
    rooms: list[SharedAreaRoom]
    occupant_count: int
    created_at: datetime
