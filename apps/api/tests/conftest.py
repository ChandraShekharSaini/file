import atexit
import os
import tempfile
import uuid
from pathlib import Path

os.environ.setdefault("SECRET_KEY", "x" * 32)

_test_database_url = os.environ.get("TEST_DATABASE_URL")
_temporary_database: Path | None = None
if not _test_database_url:
    _temporary_database = Path(tempfile.gettempdir()) / f"check-in-test-{uuid.uuid4().hex}.sqlite3"
    _test_database_url = f"sqlite:///{_temporary_database.as_posix()}"

os.environ["TEST_DATABASE_URL"] = _test_database_url
os.environ["DATABASE_URL"] = _test_database_url
os.environ["COOKIE_SECURE"] = "false"
os.environ["ENVIRONMENT"] = "test"
os.environ.setdefault("PUBLIC_LEAD_RATE_LIMIT_PER_MINUTE", "10000")

import app.models  # noqa: F401
from app.core.database import Base, engine

Base.metadata.create_all(engine)


def _remove_temporary_database() -> None:
    if _temporary_database is None:
        return
    engine.dispose()
    for path in (
        _temporary_database,
        Path(f"{_temporary_database}-journal"),
        Path(f"{_temporary_database}-wal"),
        Path(f"{_temporary_database}-shm"),
    ):
        path.unlink(missing_ok=True)


atexit.register(_remove_temporary_database)
