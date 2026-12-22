import logging

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import text

from app.api.router import api_router
from app.core.config import get_settings
from app.core.database import engine
from app.core.exceptions import register_exception_handlers
from app.core.logging import configure_logging

settings = get_settings()
configure_logging()

app = FastAPI(
    title="Reception Check-in Management",
    docs_url="/api/docs" if settings.show_docs else None,
    openapi_url="/api/openapi.json" if settings.show_docs else None,
)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PATCH", "DELETE"],
    allow_headers=["Content-Type", "X-CSRF-Token", "Idempotency-Key"],
)
register_exception_handlers(app)
app.include_router(api_router)


@app.get("/health/live", include_in_schema=False)
def live() -> dict[str, str]:
    return {"status": "ok"}


@app.get("/health/ready", include_in_schema=False)
def ready() -> JSONResponse:
    try:
        with engine.connect() as conn:
            conn.execute(text("SELECT 1"))
    except Exception as exc:
        logging.getLogger(__name__).exception("Database readiness check failed")
        # No credentials here: only the driver error type and the host being dialled.
        return JSONResponse(
            status_code=503,
            content={
                "status": "db_unavailable",
                "host": engine.url.host,
                "error": type(exc).__name__,
            },
        )
    return JSONResponse({"status": "ok"})
