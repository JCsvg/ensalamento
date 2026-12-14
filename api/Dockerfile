FROM python:3.14-slim AS build
COPY --from=ghcr.io/astral-sh/uv:0.13.8 /uv /bin/uv
WORKDIR /app
COPY pyproject.toml uv.lock ./
RUN uv sync --frozen --no-dev --no-install-project
FROM python:3.14-slim
WORKDIR /app
COPY --from=build /app/.venv .venv
ENV PATH="/app/.venv/bin:$PATH"
COPY . .
CMD ["sh","-c","alembic upgrade head && python seed.py && exec uvicorn main:app --host 0.0.0.0 --port 3000"]
