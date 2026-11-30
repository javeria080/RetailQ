"""
RETAILQ AI Service - Database Layer
Talks to the SAME MySQL database the Node backend's Prisma client
uses. Reads go through pandas (`read_sql_df`) for ML feature
engineering; writes go through SQLAlchemy Core `execute()` using the
exact table/column names Prisma generates (see
backend/prisma/schema.prisma, "AI INSIGHTS MODULE" section).

This module intentionally does NOT use an ORM model layer — Prisma
already owns migrations/schema for these tables. SQLAlchemy Core here
is just a typed, parameterized SQL executor.
"""
import threading
import uuid
from contextlib import contextmanager
from typing import Iterable
from datetime import datetime, timezone

import pandas as pd
from sqlalchemy import bindparam, create_engine, text
from sqlalchemy.engine import Engine

from app.config import settings
from app.logger import logger

_engine: Engine | None = None
_engine_lock = threading.Lock()


def get_engine() -> Engine:
    global _engine
    if _engine is None:
        with _engine_lock:
            if _engine is None:
                if not settings.DATABASE_URL:
                    raise RuntimeError(
                        "DATABASE_URL is not configured. Copy ai-service/.env.example to .env and set it "
                        "(e.g. mysql+pymysql://USER:PASSWORD@localhost:3306/retailq_db)."
                    )
                _engine = create_engine(
                    settings.DATABASE_URL,
                    pool_size=settings.DB_POOL_SIZE,
                    pool_recycle=settings.DB_POOL_RECYCLE_SECONDS,
                    pool_pre_ping=True,
                    future=True,
                )
                logger.info("AI service database engine initialized")
    return _engine


@contextmanager
def get_connection():
    engine = get_engine()
    conn = engine.connect()
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


# `transaction()` is the same context manager under a name that says what it is for:
#     with transaction() as conn:
#         execute("DELETE ...", conn=conn)
#         execute("INSERT ...", rows, conn=conn)
# Everything inside commits together or rolls back together, so a failed
# INSERT can never leave a table emptied by the preceding DELETE.
transaction = get_connection


def build_statement(query: str, expanding: Iterable[str] = ()):
    """Wraps raw SQL in a SQLAlchemy `text()` statement.

    Names listed in `expanding` become *expanding* bind parameters, so a
    list value is safely bound as `IN (:p_1, :p_2, ...)` instead of being
    spliced into the SQL string:

        build_statement("DELETE FROM t WHERE type IN :types", expanding=("types",))
        # executed with {"types": ["A", "B"]}
    """
    statement = text(query)
    names = tuple(expanding)
    if names:
        statement = statement.bindparams(*[bindparam(name, expanding=True) for name in names])
    return statement


def read_sql_df(query: str, params: dict | None = None, expanding: Iterable[str] = ()) -> pd.DataFrame:
    """Run a read query and return a pandas DataFrame. Used for every
    feature-engineering step (sales history, sale items, customers...)."""
    engine = get_engine()
    with engine.connect() as conn:
        return pd.read_sql(build_statement(query, expanding), conn, params=params or {})


def execute(query: str, params: dict | list[dict] | None = None, expanding: Iterable[str] = (), conn=None) -> int:
    """Run a write statement (INSERT/UPDATE/DELETE). Returns affected rowcount."""
    statement = build_statement(query, expanding)

    def _run(connection) -> int:
        if isinstance(params, list):
            if params:
                res = connection.execute(statement, params)
                return int(res.rowcount or 0)
            return 0
        res = connection.execute(statement, params or {})
        return int(res.rowcount or 0)

    if conn is not None:
        return _run(conn)
    with get_connection() as own_conn:
        return _run(own_conn)


def new_id() -> str:
    """Matches Prisma's `@default(uuid())` (a standard UUIDv4 string),
    stored as VARCHAR(191) exactly like every other id column."""
    return str(uuid.uuid4())


def now_utc() -> datetime:
    # Prisma writes DATETIME(3) in UTC; naive-UTC datetimes round-trip
    # correctly through PyMySQL for that column type.
    return datetime.now(timezone.utc).replace(tzinfo=None)
