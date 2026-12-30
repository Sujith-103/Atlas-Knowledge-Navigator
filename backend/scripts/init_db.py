from __future__ import annotations

import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.db import apply_migrations, check_database, sanitize_db_error, verify_schema


def main() -> int:
    connected, has_vector, err = check_database()
    if not connected:
        print(f"Database not connected: {err}")
        return 1

    print(f"Connected to PostgreSQL (pgvector currently enabled: {has_vector})")
    try:
        apply_migrations()
        report = verify_schema()
        print("Schema verification:")
        print(json.dumps(report, indent=2, default=str))
        return 0
    except Exception as exc:
        print(f"Migration/verification failed: {sanitize_db_error(exc)}")
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
