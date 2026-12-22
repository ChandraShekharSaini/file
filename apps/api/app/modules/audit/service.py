import uuid
from typing import Any

from sqlalchemy.orm import Session

from app.modules.audit.models import AuditLog


def record(
    db: Session,
    user_id: uuid.UUID | None,
    action: str,
    entity_type: str,
    entity_id: uuid.UUID | None = None,
    **meta: Any,
) -> None:
    """Adds an audit row to the caller's transaction. Never pass secrets or visitor PII."""
    db.add(
        AuditLog(user_id=user_id, action=action, entity_type=entity_type, entity_id=entity_id, meta=meta)
    )
