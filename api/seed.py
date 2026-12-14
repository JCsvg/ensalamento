import os
from datetime import datetime, time, timedelta

from core import Database, engine, hasher, zone
from main import slot
from schemas import Slot


def seed(db):
    if db.rows("SELECT id FROM users LIMIT 1"):
        return
    for code in ("COMP", "MAT"):
        db.insert("departments", dict(name=code, code=code))
    db.insert("buildings", dict(name="Centro de Ciências", code="B"))
    for role in ("admin", "coordenacao", "professor", "visitante"):
        db.insert(
            "users",
            dict(
                email=role + "@campus.test",
                role=role if role != "visitante" else "coordenacao",
                name=role,
                department_id=2 if role == "visitante" else 1,
                password_hash=hasher.hash(os.environ["DEMO_PASSWORD"]),
            ),
        )
    for n in range(1, 6):
        db.insert(
            "rooms",
            dict(
                building_id=1,
                code=f"20{n}",
                capacity=20 + n * 10,
                kind="aula" if n < 4 else "laboratorio",
                resources=["projetor", "climatização"],
                active=True,
            ),
        )
    today = datetime.now(zone).date()
    start = today - timedelta(days=today.weekday() + 14)
    db.insert(
        "terms",
        dict(name="Semestre letivo", starts=start, ends=start + timedelta(weeks=18)),
    )
    admin = db.one("SELECT * FROM users WHERE id=1")
    for i, name in enumerate(
        [
            "Algoritmos",
            "Redes",
            "Banco de dados",
            "Cálculo I",
            "Engenharia de software",
            "Sistemas digitais",
        ]
    ):
        course = db.insert(
            "courses", dict(department_id=1, name=name, code=f"CC{i}", hours=60)
        )
        section = db.insert(
            "sections",
            dict(
                course_id=course["id"],
                term_id=1,
                code="A",
                teacher_id=3,
                seats=28,
                kind="aula",
                resources=["projetor"],
            ),
        )
        hour = [8, 10, 14, 9, 13, 16][i]
        slot(
            section["id"],
            Slot(room_id=1, weekday=i % 5 + 1, starts=time(hour), ends=time(hour + 2)),
            db,
            admin,
        )


if __name__ == "__main__":
    with Database(engine) as db:
        seed(db)
        db.commit()
