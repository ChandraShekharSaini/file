from datetime import UTC, datetime, timedelta
from pathlib import Path

from sqlalchemy import inspect, select, text
from sqlalchemy.orm import Session

import app.models  # noqa: F401
from app.core.database import Base, create_database_engine
from app.modules.audit.models import AuditLog
from app.modules.auth.models import AuthSession
from app.modules.users.models import Role, User


def test_sqlite_schema_json_and_foreign_keys(tmp_path: Path) -> None:
    database_path = (tmp_path / "test.sqlite3").as_posix()
    engine = create_database_engine(f"sqlite:///{database_path}")
    try:
        Base.metadata.create_all(engine)
        assert {"brands", "users", "leads", "audit_logs"} <= set(
            inspect(engine).get_table_names()
        )

        with Session(engine) as session:
            user = User(
                full_name="SQLite test",
                email="sqlite@example.test",
                password_hash="not-a-real-password",
                role=Role.super_admin,
            )
            session.add(
                AuditLog(action="test", entity_type="test", meta={"source": "sqlite"})
            )
            session.add(user)
            session.flush()
            session.add(
                AuthSession(
                    token_hash="a" * 64,
                    csrf_token="b" * 64,
                    user_id=user.id,
                    expires_at=datetime.now(UTC) + timedelta(hours=1),
                )
            )
            session.commit()
            saved = session.scalar(select(AuditLog))
            assert saved is not None
            assert saved.meta == {"source": "sqlite"}
            assert saved.created_at.tzinfo is not None
            auth_session = session.scalar(select(AuthSession))
            assert auth_session is not None
            assert auth_session.expires_at.utcoffset() == timedelta(0)

        with engine.connect() as connection:
            assert connection.exec_driver_sql("PRAGMA foreign_keys").scalar_one() == 1
            local_date = connection.execute(
                text("SELECT date(timezone(:zone, :timestamp))"),
                {"zone": "Asia/Kolkata", "timestamp": "2026-01-01 20:00:00"},
            ).scalar_one()
            assert local_date == "2026-01-02"
    finally:
        engine.dispose()
