import hashlib
import logging
import os
import secrets
import smtplib
from datetime import datetime, timedelta
from email.message import EmailMessage
from typing import Annotated
from zoneinfo import ZoneInfo

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import VerificationError
from fastapi import APIRouter, Depends, FastAPI, HTTPException, Request, Response
from fastapi.encoders import jsonable_encoder
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import create_engine, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from schemas import Login, Password

zone = ZoneInfo("America/Sao_Paulo")
engine = create_engine(
    os.environ["DATABASE_URL"], hide_parameters=True, pool_pre_ping=True
)
key = os.environ["JWT_SECRET"]
hasher = PasswordHasher()
app = FastAPI(title="Ensalamento", version="1.0")
api = APIRouter(prefix="/api/v1")


def fail(status, message, code="invalid", **details):
    raise HTTPException(status, dict(code=code, message=message, details=details))


@app.exception_handler(HTTPException)
def error(_, exc):
    return JSONResponse({"error": jsonable_encoder(exc.detail)}, exc.status_code)


@app.exception_handler(RequestValidationError)
def invalid(_, exc):
    return JSONResponse(
        {
            "error": dict(
                code="validation",
                message="Confira os campos",
                details={"fields": [e["loc"] for e in exc.errors()]},
            )
        },
        422,
    )


@app.exception_handler(IntegrityError)
def constraint(_, exc):
    code = exc.orig.diag.constraint_name
    status = 422 if exc.orig.sqlstate in ("23514", "23502") else 409
    return JSONResponse(
        {
            "error": dict(
                code=code or "constraint",
                message="Conflito de horário ou registro em uso",
                details={},
            )
        },
        status,
    )


def send(address, body):
    msg = EmailMessage()
    msg["To"] = address
    msg["From"] = "agenda@campus.test"
    msg["Subject"] = "Atualização da agenda"
    msg.set_content(body)
    try:
        with smtplib.SMTP(
            os.getenv("SMTP_HOST", "localhost"),
            int(os.getenv("SMTP_PORT", "1025")),
            timeout=2,
        ) as smtp:
            smtp.send_message(msg)
    except OSError:
        logging.warning("SMTP indisponível")


class Database(Session):
    def rows(self, sql, **params):
        return [dict(r) for r in self.execute(text(sql), params).mappings()]

    def one(self, sql, **params):
        result = self.rows(sql, **params)
        if not result:
            fail(404, "Registro não encontrado")
        return result[0]

    def insert(self, table, values):
        # Nomes de coluna vêm exclusivamente dos modelos validados pelo servidor.
        return self.one(
            f"INSERT INTO {table} ({','.join(values)}) VALUES ({','.join(':' + k for k in values)}) RETURNING *",
            **values,
        )

    def notify(self, uid, message):
        self.info.setdefault("mail", []).append(
            (self.one("SELECT email FROM users WHERE id=:id", id=uid)["email"], message)
        )


def transaction():
    with Database(engine) as db:
        yield db
        db.commit()
        for args in db.info.get("mail", []):
            send(*args)


DB = Annotated[Database, Depends(transaction, scope="function")]


def digest(raw):
    return hashlib.sha256(raw.encode()).hexdigest()


def verify(user, password):
    try:
        return hasher.verify(user["password_hash"], password)
    except VerificationError:
        return False


def current(
    db: DB,
    auth: Annotated[
        HTTPAuthorizationCredentials | None, Depends(HTTPBearer(auto_error=False))
    ],
):
    try:
        uid = int(
            jwt.decode(auth.credentials if auth else "", key, algorithms=["HS256"])[
                "sub"
            ]
        )
    except jwt.InvalidTokenError:
        fail(401, "Entre novamente")
    users = db.rows(
        "SELECT id,name,email,department_id,role FROM users WHERE active AND id=:id",
        id=uid,
    )
    if not users:
        fail(401, "Conta indisponível")
    return users[0]


User = Annotated[dict, Depends(current)]


def permit(user, department=None, admin=False):
    if user["role"] == "admin":
        return
    if (
        admin
        or user["role"] != "coordenacao"
        or department not in (None, user["department_id"])
    ):
        fail(403, "Sem permissão para este departamento")


def issue(db, res, uid, family):
    now = datetime.now(zone)
    raw = secrets.token_urlsafe(48)
    db.insert(
        "tokens",
        dict(
            user_id=uid,
            digest=digest(raw),
            family=family,
            expires_at=now + timedelta(days=7),
        ),
    )
    res.set_cookie(
        "refresh",
        raw,
        httponly=True,
        secure=os.getenv("SECURE_COOKIE", "true") == "true",
        samesite="strict",
        path="/api/v1/auth",
        max_age=604800,
    )
    return {
        "access_token": jwt.encode(
            {"sub": str(uid), "exp": now + timedelta(minutes=15)},
            key,
            algorithm="HS256",
        )
    }


attempts = {}


@api.post("/auth/login")
def login(data: Login, request: Request, response: Response, db: DB):
    now = datetime.now(zone)
    for identifier in [request.client.host, data.email.lower()]:
        recent = [
            t for t in attempts.get(identifier, []) if now - t < timedelta(minutes=1)
        ]
        if len(recent) >= 10:
            fail(429, "Aguarde um minuto")
        attempts[identifier] = recent + [now]
    users = db.rows(
        "SELECT * FROM users WHERE active AND lower(email)=lower(:email)",
        email=data.email,
    )
    if not users or not verify(users[0], data.password):
        fail(401, "Credenciais inválidas")
    return issue(db, response, users[0]["id"], secrets.token_hex(16))


@api.post("/auth/refresh")
def refresh(request: Request, response: Response, db: DB):
    found = db.rows(
        "SELECT * FROM tokens WHERE digest=:d AND revoked_at IS NULL AND expires_at>now() FOR UPDATE",
        d=digest(request.cookies.get("refresh", "")),
    )
    if not found:
        fail(401, "Sessão expirada")
    token = found[0]
    if token["used_at"]:
        db.execute(
            text("UPDATE tokens SET revoked_at=now() WHERE family=:family"), token
        )
        db.commit()  # A revogação precisa sobreviver ao retorno 401.
        fail(401, "Sessão reutilizada")
    db.execute(text("UPDATE tokens SET used_at=now() WHERE digest=:digest"), token)
    return issue(db, response, token["user_id"], token["family"])


@api.post("/auth/logout", status_code=204)
def logout(request: Request, response: Response, db: DB):
    db.execute(
        text("UPDATE tokens SET revoked_at=now() WHERE digest=:d"),
        {"d": digest(request.cookies.get("refresh", ""))},
    )
    response.delete_cookie("refresh", path="/api/v1/auth")


@api.get("/me")
def me(user: User):
    return user


@api.put("/me/password", status_code=204)
def password(data: Password, user: User, db: DB):
    if not verify(db.one("SELECT * FROM users WHERE id=:id", **user), data.current):
        fail(401, "Senha incorreta")
    db.execute(
        text("UPDATE users SET password_hash=:h WHERE id=:id"),
        dict(h=hasher.hash(data.password), **user),
    )
    db.execute(text("DELETE FROM tokens WHERE user_id=:id"), user)
