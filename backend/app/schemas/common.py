from datetime import date, datetime
from typing import Annotated, Generic, TypeVar

from pydantic import BaseModel, BeforeValidator, ConfigDict, Field

T = TypeVar("T")


class ORMModel(BaseModel):
    model_config = ConfigDict(from_attributes=True)


class Page(BaseModel, Generic[T]):
    items: list[T]
    total: int
    page: int
    size: int
    pages: int


class Message(BaseModel):
    message: str


def _parse_month(value):
    """Accept 'YYYY-MM', 'YYYY-MM-DD' or a date and normalise to the first day of the month."""
    if isinstance(value, datetime):
        value = value.date()
    if isinstance(value, date):
        return value.replace(day=1)
    if isinstance(value, str):
        text = value.strip()
        try:
            if len(text) == 7:
                return datetime.strptime(text, "%Y-%m").date()
            return datetime.strptime(text[:10], "%Y-%m-%d").date().replace(day=1)
        except ValueError as exc:
            raise ValueError("Month must be in YYYY-MM format") from exc
    raise ValueError("Month must be in YYYY-MM format")


MonthDate = Annotated[date, BeforeValidator(_parse_month)]

Money = Annotated[float, Field(ge=0)]
