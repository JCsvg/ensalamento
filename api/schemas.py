from datetime import date, datetime, time
from typing import Literal

from pydantic import AwareDatetime, BaseModel, ConfigDict, Field


class Input(BaseModel):
    model_config = ConfigDict(
        extra="forbid", str_strip_whitespace=True, str_min_length=1
    )


class Login(Input):
    email: str
    password: str


class Password(Input):
    current: str
    password: str = Field(min_length=8)


class Named(Input):
    name: str
    code: str


class Account(Input):
    name: str
    email: str = Field(pattern=r"^[^@ ]+@[^@ ]+$")
    password: str | None = Field(default=None, min_length=8)
    department_id: int
    role: Literal["admin", "professor", "coordenacao"]
    active: bool = True


class Requirements(Input):
    kind: Literal["aula", "laboratorio", "auditorio"]
    resources: list[str] = []


class Room(Requirements):
    building_id: int
    code: str
    capacity: int = Field(gt=0)
    active: bool = True


class Term(Input):
    name: str
    starts: date
    ends: date


class Holiday(Input):
    term_id: int
    day: date
    description: str


class Course(Named):
    department_id: int
    hours: int = Field(gt=0)


class Section(Requirements):
    course_id: int
    term_id: int
    code: str
    teacher_id: int
    seats: int = Field(gt=0)


class Slot(Input):
    room_id: int
    weekday: int = Field(ge=1, le=6)
    starts: time
    ends: time
    override_reason: str | None = None


class Reason(Input):
    reason: str


class Window(Input):
    room_id: int
    starts_at: AwareDatetime
    ends_at: AwareDatetime


class Event(Window):
    label: str
    teacher_id: int
    description: str | None = None


class Move(Reason):
    room_id: int
    starts_at: AwareDatetime | None = None
    ends_at: AwareDatetime | None = None
    scope: Literal["one", "future", "all"] = "one"
    override_reason: str | None = None


class Proposal(Window):
    occupancy_id: int | None = None
    label: str


class Occupancy(BaseModel):
    id: int
    room_id: int
    teacher_id: int
    label: str
    starts_at: datetime
    ends_at: datetime
    slot_id: int | None
    room: str


class Page[T](BaseModel):
    items: list[T]
    total: int
