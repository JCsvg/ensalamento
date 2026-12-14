from datetime import date, datetime, time, timedelta

from fastapi.encoders import jsonable_encoder
from psycopg.types.json import Jsonb
from sqlalchemy import text

from core import fail, permit, zone
from schemas import Event, Move


def days(db, term_id, weekday):
    term = db.one("SELECT * FROM terms WHERE id=:id FOR SHARE", id=term_id)
    holidays = {
        h["day"]
        for h in db.rows("SELECT day FROM holidays WHERE term_id=:id", id=term_id)
    }
    return list(recurrences(term["starts"], term["ends"], weekday, holidays))


def recurrences(start, end, weekday, holidays):
    day = start + timedelta(days=(weekday - start.isoweekday()) % 7)
    while day <= end:
        if day not in holidays:
            yield day
        day += timedelta(days=7)


def interval(start, end):
    a, b = start.astimezone(zone), end.astimezone(zone)
    if (
        a >= b
        or a.date() != b.date()
        or a.isoweekday() > 6
        or a.time() < time(7)
        or b.time() > time(23)
    ):
        fail(422, "Use um intervalo entre 7h e 23h, de segunda a sábado")
    return a, b


def week_range(week):
    try:
        monday = date.fromisoformat(week)
        if monday.strftime("%G-W%V") != week:
            raise ValueError
    except ValueError:
        fail(422, "Semana inválida")
    start = datetime.combine(monday, time.min, zone)
    return start, start + timedelta(days=7)


def compatible(db, room_id, section=None, override=None):
    room = db.one("SELECT * FROM rooms WHERE id=:id AND active FOR SHARE", id=room_id)
    if (
        section
        and not override
        and (
            room["capacity"] < section["seats"]
            or room["kind"] != section["kind"]
            or not set(section["resources"]) <= set(room["resources"])
        )
    ):
        fail(422, "A sala não atende à turma. Informe o motivo da exceção.")


def check(db, rows):
    # Sempre reserve os recursos na mesma ordem. Duas inserções concorrentes
    # no índice GiST poderiam esperar uma pela outra antes de retornar 409.
    keys = {
        (kind, row[key])
        for row in rows
        for kind, key in [(1, "room_id"), (2, "teacher_id")]
    }
    for kind, resource in sorted(keys):
        db.execute(
            text("SELECT pg_advisory_xact_lock(:kind,:resource)"),
            {"kind": kind, "resource": resource},
        )
    conflicts = []
    ids = [r["id"] for r in rows if "id" in r]
    for row in rows:
        interval(row["starts_at"], row["ends_at"])
        conflicts.extend(
            db.rows(
                """SELECT o.id AS occupancy_id,r.code AS room,o.starts_at,o.ends_at,o.label,o.room_id
    FROM occupancies o JOIN rooms r ON r.id=o.room_id
    WHERE o.active AND NOT (o.id=ANY(:ids)) AND (o.room_id=:room_id OR o.teacher_id=:teacher_id)
    AND o.starts_at<:ends_at AND o.ends_at>:starts_at""",
                ids=ids,
                **row,
            )
        )
    if conflicts:
        code = (
            "room_conflict"
            if conflicts[0]["room_id"] == rows[0]["room_id"]
            else "teacher_conflict"
        )
        fail(409, "Horário ocupado", code, conflicts=conflicts)


def record(db, user, row, action, before=None, reason=None):
    db.insert(
        "history",
        dict(
            author_id=user["id"],
            occupancy_id=row["id"],
            action=action,
            before_state=Jsonb(jsonable_encoder(before)),
            after_state=Jsonb(jsonable_encoder(row)),
            reason=reason,
        ),
    )
    if before:
        db.notify(
            row["teacher_id"],
            f"{row['label']} · {action} · {row['starts_at'].astimezone(zone)} · sala {row['room_id']} · {reason}",
        )


def create(db, user, rows, reason=None):
    # A consulta explica os conflitos. As duas EXCLUDE protegem o intervalo até o commit.
    check(db, rows)
    result = []
    for item in rows:
        row = db.insert("occupancies", item)
        record(db, user, row, "criação", reason=reason)
        result.append(row)
    return result


def event(db, user, data: Event):
    teacher = db.one(
        "SELECT * FROM users WHERE id=:id AND active AND role='professor'",
        id=data.teacher_id,
    )
    permit(user, teacher["department_id"])
    compatible(db, data.room_id)
    return create(
        db,
        user,
        [
            dict(
                **data.model_dump(exclude_none=True),
                department_id=teacher["department_id"],
            )
        ],
    )[0]


def occupancy(db, user, id):
    row = db.one("SELECT * FROM occupancies WHERE id=:id FOR UPDATE", id=id)
    permit(user, row["department_id"])
    if not row["active"]:
        fail(409, "Ocupação cancelada")
    return row


def cancel(db, user, row, reason):
    updated = db.one(
        "UPDATE occupancies SET active=false WHERE id=:id RETURNING *", id=row["id"]
    )
    record(db, user, updated, "cancelamento", row, reason)
    return updated


def move(db, user, id, data: Move):
    target = occupancy(db, user, id)
    section = None
    source = [target]
    if target["slot_id"]:
        section = db.one(
            "SELECT s.* FROM sections s JOIN slots w ON s.id=w.section_id WHERE w.id=:slot_id",
            **target,
        )
        if data.scope != "one":
            source = db.rows(
                "SELECT * FROM occupancies WHERE active AND slot_id=:slot_id AND (:all_dates OR starts_at>=:starts_at) ORDER BY id FOR UPDATE",
                all_dates=data.scope == "all",
                **target,
            )
    compatible(db, data.room_id, section, data.override_reason)
    if bool(data.starts_at) != bool(data.ends_at):
        fail(422, "Informe início e fim")
    proposed = []
    for row in source:
        new = dict(row, room_id=data.room_id)
        if data.starts_at:
            delta = (
                row["starts_at"].astimezone(zone).date()
                - target["starts_at"].astimezone(zone).date()
            )
            new.update(
                starts_at=data.starts_at.astimezone(zone) + delta,
                ends_at=data.ends_at.astimezone(zone) + delta,
            )
            if section and new["starts_at"].date() not in days(
                db, section["term_id"], new["starts_at"].isoweekday()
            ):
                fail(422, "Data sem aula")
        proposed.append(new)
    check(db, proposed)
    for before, new in zip(source, proposed):
        db.one(
            "UPDATE occupancies SET room_id=:room_id,starts_at=:starts_at,ends_at=:ends_at WHERE id=:id RETURNING id",
            **new,
        )
        record(
            db,
            user,
            new,
            "realocação",
            before,
            data.reason
            + (" · " + data.override_reason if data.override_reason else ""),
        )
    return proposed
