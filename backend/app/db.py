from __future__ import annotations

import logging
import re
from contextlib import contextmanager
from pathlib import Path
from threading import Lock
from typing import Iterator
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

import psycopg
from pgvector.psycopg import register_vector
from psycopg.rows import dict_row
from psycopg_pool import ConnectionPool

from app.config import settings

logger = logging.getLogger(__name__)

MIGRATIONS_DIR = Path(__file__).resolve().parent / "migrations"
MIGRATION_PATH = MIGRATIONS_DIR / "001_init.sql"

_pool: ConnectionPool | None = None
_pool_lock = Lock()

_CREDENTIAL_PATTERN = re.compile(r"(postgres(?:ql)?://)([^@\s/]+)(@)", re.IGNORECASE)


def sanitize_db_error(error: Exception | str) -> str:
    """Redact any credentials or connection passwords before returning/logging errors."""
    text = str(error)
    text = _CREDENTIAL_PATTERN.sub(r"\1***:***\3", text)
    text = re.sub(r"(password=)[^\s&']+", r"\1***", text, flags=re.IGNORECASE)
    return text


def normalize_database_url(raw_url: str) -> str:
    """Ensure Neon PostgreSQL URLs enforce TLS (sslmode=require) without logging secrets."""
    url = raw_url.strip()
    if not url:
        return ""

    parts = urlsplit(url)
    host = (parts.hostname or "").lower()
    query_items = dict(parse_qsl(parts.query, keep_blank_values=True))

    if "neon.tech" in host and "sslmode" not in query_items:
        query_items["sslmode"] = "require"

    return urlunsplit((parts.scheme, parts.netloc, parts.path, urlencode(query_items), parts.fragment))


def is_pooled_url(url: str) -> bool:
    host = (urlsplit(url).hostname or "").lower()
    return "-pooler" in host


def _get_pool() -> ConnectionPool:
    global _pool
    url = normalize_database_url(settings.database_url)
    if not url:
        raise RuntimeError(
            "DATABASE_URL is not configured. Set it in backend/.env to connect to Neon PostgreSQL."
        )

    if _pool is None:
        with _pool_lock:
            if _pool is None:
                kwargs: dict[str, object] = {
                    "row_factory": dict_row,
                    "connect_timeout": 12,
                }
                # PgBouncer transaction pooling on Neon -pooler requires disabling prepared statements
                if is_pooled_url(url):
                    kwargs["prepare_threshold"] = None

                _pool = ConnectionPool(
                    conninfo=url,
                    min_size=0,
                    max_size=16,
                    max_idle=120,
                    timeout=20,
                    reconnect_timeout=15,
                    check=ConnectionPool.check_connection,
                    kwargs=kwargs,
                    open=True,
                )
                logger.info(
                    "Initialized PostgreSQL connection pool (pooled_endpoint=%s)",
                    is_pooled_url(url),
                )
    return _pool


def close_pool() -> None:
    global _pool
    with _pool_lock:
        if _pool is not None:
            try:
                _pool.close(timeout=5)
            except Exception as exc:
                logger.debug("Ignoring pool close error during shutdown: %s", sanitize_db_error(exc))
            _pool = None


@contextmanager
def get_conn(register_pgvector: bool = True) -> Iterator[psycopg.Connection]:
    pool = _get_pool()
    with pool.connection() as conn:
        try:
            if register_pgvector:
                register_vector(conn)
            yield conn
            conn.commit()
        except Exception:
            conn.rollback()
            raise


def check_database() -> tuple[bool, bool, str | None]:
    """Return (connected, pgvector_enabled, sanitized_error_message)."""
    url = normalize_database_url(settings.database_url)
    if not url:
        return (
            False,
            False,
            "DATABASE_URL is not set in backend/.env.",
        )

    try:
        pool = _get_pool()
        with pool.connection() as conn:
            with conn.cursor() as cur:
                cur.execute("SELECT 1")
                cur.execute(
                    "SELECT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'vector')"
                )
                row = cur.fetchone()
                has_vector = bool(row and row.get("exists", False)) if isinstance(row, dict) else bool(row and row[0])
                return True, has_vector, None
    except Exception as exc:
        return False, False, sanitize_db_error(exc)


def apply_migrations() -> None:
    """Safely apply all ordered SQL migrations idempotently using direct URL when available."""
    raw_url = settings.migration_database_url
    url = normalize_database_url(raw_url)
    if not url:
        raise RuntimeError("DATABASE_URL is not configured for migrations.")

    sql_files = sorted(MIGRATIONS_DIR.glob("*.sql"))
    connect_kwargs: dict[str, object] = {
        "autocommit": True,
        "connect_timeout": 15,
    }
    if is_pooled_url(url):
        logger.warning(
            "Applying migrations via pooled endpoint; prefer DATABASE_URL_UNPOOLED (direct) for DDL."
        )
        connect_kwargs["prepare_threshold"] = None

    with psycopg.connect(url, **connect_kwargs) as conn:
        with conn.cursor() as cur:
            for sql_file in sql_files:
                cur.execute(sql_file.read_text(encoding="utf-8"))
                logger.info("Applied migration %s", sql_file.name)
    logger.info("All %d schema migrations applied successfully.", len(sql_files))


def verify_schema() -> dict[str, object]:
    """Inspect active pgvector extension, tables, vector(768) columns, foreign keys, and indexes."""
    raw_url = settings.migration_database_url
    url = normalize_database_url(raw_url)
    connect_kwargs: dict[str, object] = {"row_factory": dict_row, "connect_timeout": 12}
    if is_pooled_url(url):
        connect_kwargs["prepare_threshold"] = None

    with psycopg.connect(url, **connect_kwargs) as conn:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT extname, extversion FROM pg_extension WHERE extname = 'vector'"
            )
            ext = cur.fetchone()
            cur.execute(
                """
                SELECT tablename
                FROM pg_tables
                WHERE schemaname = 'public'
                ORDER BY tablename
                """
            )
            tables = [r["tablename"] for r in cur.fetchall()]
            cur.execute(
                """
                SELECT table_name, column_name, format_type(a.atttypid, a.atttypmod) AS col_type
                FROM information_schema.columns c
                JOIN pg_attribute a
                  ON a.attrelid = (quote_ident(c.table_schema) || '.' || quote_ident(c.table_name))::regclass
                 AND a.attname = c.column_name
                WHERE c.table_schema = 'public'
                  AND c.udt_name = 'vector'
                ORDER BY table_name, column_name
                """
            )
            vector_columns = [dict(r) for r in cur.fetchall()]
            cur.execute(
                """
                SELECT tc.table_name, kcu.column_name,
                       ccu.table_name AS foreign_table_name,
                       rc.delete_rule
                FROM information_schema.table_constraints tc
                JOIN information_schema.key_column_usage kcu
                  ON tc.constraint_name = kcu.constraint_name
                JOIN information_schema.constraint_column_usage ccu
                  ON ccu.constraint_name = tc.constraint_name
                JOIN information_schema.referential_constraints rc
                  ON rc.constraint_name = tc.constraint_name
                WHERE tc.constraint_type = 'FOREIGN KEY'
                  AND tc.table_schema = 'public'
                ORDER BY tc.table_name, kcu.column_name
                """
            )
            foreign_keys = [dict(r) for r in cur.fetchall()]
            cur.execute(
                """
                SELECT tablename, indexname, indexdef
                FROM pg_indexes
                WHERE schemaname = 'public'
                ORDER BY tablename, indexname
                """
            )
            indexes = [dict(r) for r in cur.fetchall()]

    return {
        "pgvector": dict(ext) if ext else None,
        "tables": tables,
        "vector_columns": vector_columns,
        "foreign_keys": foreign_keys,
        "indexes": indexes,
    }
