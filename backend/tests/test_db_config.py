from __future__ import annotations

from app.db import is_pooled_url, normalize_database_url, sanitize_db_error


def test_neon_url_enforces_sslmode_require():
    raw = "postgresql://user:secret@ep-demo-pooler.us-east-2.aws.neon.tech/neondb"
    normalized = normalize_database_url(raw)
    assert "sslmode=require" in normalized
    assert is_pooled_url(normalized) is True


def test_neon_url_preserves_existing_sslmode():
    raw = "postgresql://user:secret@ep-demo.us-east-2.aws.neon.tech/neondb?sslmode=verify-full"
    normalized = normalize_database_url(raw)
    assert "sslmode=verify-full" in normalized
    assert is_pooled_url(normalized) is False


def test_sanitize_db_error_redacts_credentials():
    raw_err = "connection failed for postgresql://myuser:SuperSecretPass@ep-x.neon.tech/neondb password=OtherSecret"
    redacted = sanitize_db_error(raw_err)
    assert "SuperSecretPass" not in redacted
    assert "myuser" not in redacted
    assert "OtherSecret" not in redacted
    assert "***:***" in redacted
