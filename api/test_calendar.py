import os
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timedelta
from threading import Barrier

import pytest
from fastapi.testclient import TestClient
from hypothesis import given
from hypothesis import strategies as st
from sqlalchemy import text

from calendar_service import recurrences
from core import Database, attempts, engine, zone
from main import app
from seed import seed


@pytest.fixture(scope="module")
def client():
    assert engine.url.database.endswith("_test")
    with Database(engine) as db:
        db.execute(
            text("TRUNCATE departments,buildings,terms,users RESTART IDENTITY CASCADE")
        )
        seed(db)
        db.commit()
    with TestClient(app, base_url="https://testserver") as c:
        yield c


def login(client, role="coordenacao"):
    attempts.clear()
    response = client.post(
        "/api/v1/auth/login",
        json=dict(email=role + "@campus.test", password=os.environ["DEMO_PASSWORD"]),
    )
    assert response.status_code == 200
    return {"Authorization": "Bearer " + response.json()["access_token"]}


@given(
    st.dates(min_value=date(2020, 1, 1), max_value=date(2050, 1, 1)), st.integers(1, 6)
)
def test_holiday(start, weekday):
    holiday = start + timedelta(days=7)
    actual = list(recurrences(start, start + timedelta(days=14), weekday, {holiday}))
    assert all(d.isoweekday() == weekday and d != holiday for d in actual)
    assert len(actual) == 2


def test_rotation(client):
    login(client)
    first = client.cookies.get("refresh")
    assert client.post("/api/v1/auth/refresh").status_code == 200
    second = client.cookies.get("refresh")
    for raw in (first, second):
        assert (
            client.post(
                "/api/v1/auth/refresh", headers={"cookie": "refresh=" + raw}
            ).status_code
            == 401
        )


def test_dept(client):
    auth = login(client, "visitante")
    assert client.get("/api/v1/courses/1", headers=auth).status_code == 403
    assert client.get("/api/v1/admin/users", headers=auth).status_code == 403
    assert client.get("/api/v1/rooms/1/schedule?week=bad").status_code == 422


@pytest.mark.parametrize("iteration", range(int(os.getenv("ROUNDS", "1"))))
def test_race(client, iteration):
    auth = login(client)
    day = datetime.now(zone) + timedelta(weeks=22 + iteration)
    start = (day - timedelta(days=day.weekday())).replace(
        hour=9, minute=0, second=0, microsecond=0
    )

    def payload(hour):
        return dict(
            room_id=2,
            starts_at=(start + timedelta(hours=hour)).isoformat(),
            ends_at=(start + timedelta(hours=hour + 1)).isoformat(),
        )

    def simultaneous(paths, body):
        barrier = Barrier(2)

        def run(path):
            barrier.wait(timeout=10)
            return client.post("/api/v1/" + path, headers=auth, json=body).status_code

        with ThreadPoolExecutor(2) as pool:
            return sorted(pool.map(run, paths))

    def event(hour):
        return dict(**payload(hour), label="Seminário", teacher_id=3)

    assert simultaneous(["events", "events"], event(0)) == [201, 409]
    ids = []
    for hour in (1, 2):
        r = client.post("/api/v1/events", headers=auth, json=event(hour))
        assert r.status_code == 201
        ids.append(r.json()["id"])
    assert simultaneous(
        [f"occupancies/{i}/move" for i in ids], dict(**payload(4), reason="Troca")
    ) == [200, 409]
    with Database(engine) as db:
        assert (
            db.one(
                "SELECT count(*) AS n FROM occupancies WHERE starts_at=:d",
                d=start + timedelta(hours=4),
            )["n"]
            == 1
        )


def test_database_guards(client):
    from sqlalchemy.exc import IntegrityError

    for room, teacher, expected in [
        (1, 1, "room_conflict"),
        (2, 3, "teacher_conflict"),
    ]:
        with Database(engine) as db, pytest.raises(IntegrityError) as err:
            db.execute(
                text("""INSERT INTO occupancies (room_id,teacher_id,department_id,label,starts_at,ends_at)
   SELECT :room,:teacher,department_id,label,starts_at,ends_at FROM occupancies WHERE room_id=1 LIMIT 1"""),
                dict(room=room, teacher=teacher),
            )
        assert err.value.orig.diag.constraint_name == expected


def test_suggestions_and_decision(client):
    auth = login(client)
    with Database(engine) as db:
        row = db.one(
            "SELECT * FROM occupancies WHERE slot_id=1 AND starts_at>now() ORDER BY starts_at LIMIT 1"
        )
    path = f"/api/v1/occupancies/{row['id']}"
    options = client.get(path + "/alternatives", headers=auth)
    assert [r["id"] for r in options.json()["items"]] == [2, 3]
    teacher = login(client, "professor")
    proposal = dict(
        occupancy_id=row["id"],
        room_id=2,
        label="Troca",
        starts_at=row["starts_at"].isoformat(),
        ends_at=row["ends_at"].isoformat(),
    )
    response = client.post("/api/v1/requests", headers=teacher, json=proposal)
    assert response.status_code == 201
    approve = f"/api/v1/requests/{response.json()['id']}/approve"
    assert client.post(approve, headers=auth).status_code == 200
    assert client.post(approve, headers=auth).status_code == 409
    assert client.get(path + "/history", headers=auth).json()["total"] == 2
