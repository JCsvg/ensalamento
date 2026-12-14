from datetime import datetime, time

from fastapi import Query
from psycopg.types.json import Jsonb
from pydantic import AwareDatetime
from sqlalchemy import text

from calendar_service import (
    cancel,
    compatible,
    create,
    days,
    event,
    interval,
    move,
    occupancy,
    week_range,
)
from core import DB, User, api, app, fail, hasher, permit, zone
from schemas import (
    Account,
    Course,
    Event,
    Holiday,
    Move,
    Named,
    Occupancy,
    Page,
    Proposal,
    Reason,
    Room,
    Section,
    Slot,
    Term,
)


def page(items, limit, offset):
    return {"items": items[offset : offset + limit], "total": len(items)}


def rooms_matching(db, building_id, capacity, kind, resources, windows=()):
    rows = db.rows(
        """SELECT r.*,b.code AS building FROM rooms r JOIN buildings b ON b.id=r.building_id
 WHERE r.active AND (:building=0 OR building_id=:building) AND capacity>=:capacity AND (:kind='' OR kind=:kind)
 AND resources @> CAST(:resources AS text[]) ORDER BY capacity,r.code""",
        building=building_id,
        capacity=capacity,
        kind=kind,
        resources=resources,
    )
    busy = set()
    for start, end in windows:
        interval(start, end)
        busy.update(
            r["room_id"]
            for r in db.rows(
                "SELECT room_id FROM occupancies WHERE active AND starts_at<:end AND ends_at>:start",
                start=start,
                end=end,
            )
        )
    return [r for r in rows if r["id"] not in busy]


@api.get("/rooms")
def rooms(
    db: DB,
    building_id: int = 0,
    capacity: int = 1,
    kind: str = "",
    resources: list[str] = Query([]),
    limit: int = 100,
    offset: int = 0,
):
    return page(
        rooms_matching(db, building_id, capacity, kind, resources), limit, offset
    )


@api.get("/rooms/{id}")
def room(id: int, db: DB):
    return db.one("SELECT * FROM rooms WHERE active AND id=:id", id=id)


@api.get("/availability")
def availability(
    db: DB,
    starts_at: AwareDatetime,
    ends_at: AwareDatetime,
    capacity: int = 1,
    kind: str = "",
    resources: list[str] = Query([]),
    limit: int = 100,
    offset: int = 0,
):
    return page(
        rooms_matching(db, 0, capacity, kind, resources, [(starts_at, ends_at)]),
        limit,
        offset,
    )


@api.get("/availability/weekly")
def weekly(
    db: DB,
    term_id: int,
    weekday: int,
    starts: time,
    ends: time,
    capacity: int = 1,
    kind: str = "",
    resources: list[str] = Query([]),
    limit: int = 100,
    offset: int = 0,
):
    if weekday not in range(1, 7) or starts >= ends:
        fail(422, "Intervalo inválido")
    windows = [
        (datetime.combine(d, starts, zone), datetime.combine(d, ends, zone))
        for d in days(db, term_id, weekday)
    ]
    return page(
        rooms_matching(db, 0, capacity, kind, resources, windows), limit, offset
    )


def schedule(db, week, column, id, limit, offset):
    start, end = week_range(week)
    rows = db.rows(
        f"""SELECT o.*,r.code AS room FROM occupancies o JOIN rooms r ON r.id=o.room_id
 WHERE o.{column}=:id AND o.active AND starts_at>=:start AND starts_at<:end ORDER BY starts_at""",
        start=start,
        end=end,
        id=id,
    )
    return page(rows, limit, offset)


@api.get("/rooms/{id}/schedule", response_model=Page[Occupancy])
def grade(id: int, week: str, db: DB, limit: int = 100, offset: int = 0):
    room(id, db)
    return schedule(db, week, "room_id", id, limit, offset)


@api.get("/me/schedule", response_model=Page[Occupancy])
def agenda(week: str, db: DB, user: User, limit: int = 100, offset: int = 0):
    return schedule(db, week, "teacher_id", user["id"], limit, offset)


def access(db, user, table, row):
    if table == "courses":
        permit(user, row["department_id"])
    elif table == "sections":
        dept = db.one("SELECT department_id FROM courses WHERE id=:course_id", **row)[
            "department_id"
        ]
        permit(user, dept)
        if not db.rows(
            "SELECT id FROM users WHERE department_id=:dept AND id=:teacher_id AND role='professor'",
            dept=dept,
            **row,
        ):
            fail(422, "Professor inválido")
    else:
        permit(user, admin=True)


def public(row):
    return {k: v for k, v in row.items() if k != "password_hash"}


def save(db, user, table, data, id=None):
    row = data.model_dump()
    access(db, user, table, row)
    if id:
        old = db.one(f"SELECT * FROM {table} WHERE id=:id FOR UPDATE", id=id)
        access(db, user, table, old)
        # Alterar o vínculo de uma série já materializada exige reagendamento.
        dependencies = {
            "sections": ("slots", "section_id"),
            "terms": ("sections", "term_id"),
            "courses": ("sections", "course_id"),
        }
        if table in dependencies:
            target, fk = dependencies[table]
            if db.rows(f"SELECT id FROM {target} WHERE {fk}=:id", id=id):
                fail(409, "Registro em uso")
    if table == "users":
        password = row.pop("password")
        if password:
            row["password_hash"] = hasher.hash(password)
        elif not id:
            fail(422, "Informe a senha")
        if id:
            db.execute(text("DELETE FROM tokens WHERE user_id=:id"), {"id": id})
            if (old["department_id"], old["role"]) != (
                row["department_id"],
                row["role"],
            ) and db.rows(
                "SELECT id FROM occupancies WHERE teacher_id=:id UNION SELECT id FROM sections WHERE teacher_id=:id",
                id=id,
            ):
                fail(409, "Professor em uso")
    if table == "holidays":
        term = db.one("SELECT * FROM terms WHERE id=:term_id FOR UPDATE", **row)
        if not term["starts"] <= data.day <= term["ends"]:
            fail(422, "Fora do período")
        matches = db.rows(
            """SELECT o.* FROM occupancies o JOIN slots w ON w.id=o.slot_id JOIN sections s ON s.id=w.section_id
 WHERE o.active AND s.term_id=:term_id AND (o.starts_at AT TIME ZONE 'America/Sao_Paulo')::date=:day FOR UPDATE OF o""",
            **row,
        )
        for item in matches:
            cancel(db, user, item, data.description)
    if not id:
        return public(db.insert(table, row))
    fields = ",".join(f"{k}=:{k}" for k in row)
    return public(
        db.one(f"UPDATE {table} SET {fields} WHERE id=:id RETURNING *", id=id, **row)
    )


def register(table, schema):
    admin = table not in ("courses", "sections")
    path = ("/admin/" if admin else "/") + table

    def listing(db: DB, user: User, limit: int = 100, offset: int = 0):
        permit(user, admin=admin)
        where = ""
        if user["role"] != "admin":
            where = (
                " WHERE department_id=:department_id"
                if table == "courses"
                else " WHERE course_id IN (SELECT id FROM courses WHERE department_id=:department_id)"
            )
        return page(
            [
                public(r)
                for r in db.rows(
                    f"SELECT * FROM {table}" + where + " ORDER BY id", **user
                )
            ],
            limit,
            offset,
        )

    def detail(id: int, db: DB, user: User):
        permit(user, admin=admin)
        row = db.one(f"SELECT * FROM {table} WHERE id=:id", id=id)
        access(db, user, table, row)
        return public(row)

    def add(data: schema, db: DB, user: User):
        return save(db, user, table, data)

    def update(id: int, data: schema, db: DB, user: User):
        return save(db, user, table, data, id)

    def remove(id: int, db: DB, user: User):
        detail(id, db, user)
        db.execute(text(f"DELETE FROM {table} WHERE id=:id"), {"id": id})

    for fn, method, suffix, status in [
        (listing, "GET", "", 200),
        (add, "POST", "", 201),
        (detail, "GET", "/{id}", 200),
        (update, "PUT", "/{id}", 200),
        (remove, "DELETE", "/{id}", 204),
    ]:
        api.add_api_route(
            path + suffix,
            fn,
            methods=[method],
            status_code=status,
            name=fn.__name__ + "_" + table,
        )


for table, schema in dict(
    departments=Named,
    buildings=Named,
    users=Account,
    rooms=Room,
    terms=Term,
    holidays=Holiday,
    courses=Course,
    sections=Section,
).items():
    register(table, schema)


@api.post("/sections/{id}/slots", status_code=201)
def slot(id: int, data: Slot, db: DB, user: User):
    section = db.one(
        "SELECT s.*,c.department_id,c.name FROM sections s JOIN courses c ON s.course_id=c.id WHERE s.id=:id FOR SHARE",
        id=id,
    )
    permit(user, section["department_id"])
    compatible(db, data.room_id, section, data.override_reason)
    dates = days(db, section["term_id"], data.weekday)
    if not dates:
        fail(422, "Não há datas letivas")
    rule = db.insert(
        "slots", dict(section_id=id, **data.model_dump(exclude={"override_reason"}))
    )
    rows = [
        dict(
            slot_id=rule["id"],
            room_id=data.room_id,
            teacher_id=section["teacher_id"],
            department_id=section["department_id"],
            label=section["name"] + " · " + section["code"],
            starts_at=datetime.combine(d, data.starts, zone),
            ends_at=datetime.combine(d, data.ends, zone),
        )
        for d in dates
    ]
    return create(db, user, rows, data.override_reason)


@api.post("/events", status_code=201)
def reserve(data: Event, db: DB, user: User):
    permit(user)
    return event(db, user, data)


@api.post("/occupancies/{id}/move")
def relocate(id: int, data: Move, db: DB, user: User):
    return move(db, user, id, data)


@api.post("/occupancies/{id}/cancel")
def remove(id: int, data: Reason, db: DB, user: User):
    return cancel(db, user, occupancy(db, user, id), data.reason)


@api.get("/occupancies/{id}/history")
def history(id: int, db: DB, user: User, limit: int = 100, offset: int = 0):
    permit(
        user,
        db.one("SELECT department_id FROM occupancies WHERE id=:id", id=id)[
            "department_id"
        ],
    )
    return page(
        db.rows("SELECT * FROM history WHERE occupancy_id=:id ORDER BY id", id=id),
        limit,
        offset,
    )


@api.post("/requests", status_code=201)
def request(data: Proposal, db: DB, user: User):
    if user["role"] != "professor":
        fail(403, "Apenas professores")
    interval(data.starts_at, data.ends_at)
    if data.occupancy_id:
        target = db.one(
            "SELECT * FROM occupancies WHERE active AND id=:id", id=data.occupancy_id
        )
        if target["teacher_id"] != user["id"]:
            fail(403, "Aula de outro professor")
    return db.insert(
        "requests",
        dict(user_id=user["id"], proposal=Jsonb(data.model_dump(mode="json"))),
    )


def expire(db):
    db.execute(
        text(
            "UPDATE requests SET status='expirado' WHERE status='pendente' AND CAST(proposal->>'starts_at' AS timestamptz)<now()"
        )
    )


@api.get("/me/requests")
def mine(db: DB, user: User, limit: int = 100, offset: int = 0):
    expire(db)
    return page(
        db.rows("SELECT * FROM requests WHERE user_id=:id ORDER BY id DESC", **user),
        limit,
        offset,
    )


@api.get("/requests")
def requests(
    db: DB, user: User, status: str = "pendente", limit: int = 100, offset: int = 0
):
    permit(user)
    expire(db)
    return page(
        db.rows(
            "SELECT r.* FROM requests r JOIN users u ON r.user_id=u.id WHERE status=:status AND (:role='admin' OR u.department_id=:department_id) ORDER BY r.id",
            status=status,
            **user,
        ),
        limit,
        offset,
    )


def decide(db, user, id, status, reason=None):
    expire(db)
    row = db.one(
        "SELECT r.*,u.department_id FROM requests r JOIN users u ON r.user_id=u.id WHERE r.id=:id FOR UPDATE OF r",
        id=id,
    )
    if status == "cancelado":
        if user["id"] != row["user_id"]:
            fail(403, "Pedido de outro professor")
    else:
        permit(user, row["department_id"])
    if row["status"] != "pendente":
        fail(409, "Pedido encerrado")
    if status == "aprovado":
        proposal = row["proposal"]
        target = proposal.pop("occupancy_id")
        if target:
            if occupancy(db, user, target)["teacher_id"] != row["user_id"]:
                fail(403, "Aula de outro professor")
            move(db, user, target, Move(reason=proposal.pop("label"), **proposal))
        else:
            event(db, user, Event(teacher_id=row["user_id"], **proposal))
    db.notify(row["user_id"], f"Pedido {id} {status}. {reason or ''}")
    return db.one(
        "UPDATE requests SET status=:status,reason=:reason,decided_by=:uid WHERE id=:id RETURNING *",
        status=status,
        reason=reason,
        uid=user["id"],
        id=id,
    )


@api.post("/requests/{id}/approve")
def approve(id: int, db: DB, user: User):
    return decide(db, user, id, "aprovado")


@api.post("/requests/{id}/reject")
def reject(id: int, data: Reason, db: DB, user: User):
    return decide(db, user, id, "recusado", data.reason)


@api.post("/requests/{id}/cancel")
def cancel_request(id: int, db: DB, user: User):
    return decide(db, user, id, "cancelado")


@api.get("/occupancies/{id}/alternatives")
def alternatives(id: int, db: DB, user: User):
    item = occupancy(db, user, id)
    minimum, kind, resources = 1, "", []
    if item["slot_id"]:
        section = db.one(
            """SELECT s.* FROM slots w JOIN sections s ON s.id=w.section_id
            WHERE w.id=:slot_id""",
            **item,
        )
        minimum, kind, resources = (
            section["seats"],
            section["kind"],
            section["resources"],
        )
    matches = rooms_matching(
        db, 0, minimum, kind, resources, [(item["starts_at"], item["ends_at"])]
    )
    return page(matches, 100, 0)


app.include_router(api)
