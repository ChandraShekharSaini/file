import json
import os
from functools import lru_cache
from typing import Annotated, Literal

from pydantic import Field, SecretStr, field_validator
from pydantic_settings import (
    BaseSettings,
    DotEnvSettingsSource,
    NoDecode,
    PydanticBaseSettingsSource,
    SettingsConfigDict,
)


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    environment: Literal["development", "production", "test"] = "development"
    database_url: str = "sqlite:///./check-in.sqlite3"
    db_pool_size: int = 10
    db_max_overflow: int = 10

    secret_key: SecretStr = Field(min_length=32)
    session_ttl_minutes: int = 60 * 12
    cookie_secure: bool = False
    docs_enabled: bool | None = None  # None = on outside production, off in production
    cors_origins: Annotated[list[str], NoDecode] = ["http://localhost:5173"]

    # Web push (VAPID). Leave unset to run without push: the in-app bell still works.
    vapid_public_key: str | None = None
    vapid_private_key: SecretStr | None = None
    vapid_subject: str = "mailto:admin@example.com"

    # A visitor (same phone or email) checking in to the same sub-brand again inside this window is the
    # same visit submitted twice: no second check-in is created. Later visits are kept and flagged as repeats.
    duplicate_checkin_window_minutes: int = 15

    # Where "Contact sales" writes to when a brand reaches its plan limit (SALES_EMAIL).
    sales_email: str | None = None

    default_phone_region: str = "IN"
    app_timezone: str = "Asia/Kolkata"  # day/week/month boundaries on the dashboard
    login_rate_limit_attempts: int = 5
    login_rate_limit_window_seconds: int = 300
    idempotency_retention_hours: int = 24
    public_lead_rate_limit_per_minute: int = 20

    @classmethod
    def settings_customise_sources(
        cls,
        settings_cls: type[BaseSettings],
        init_settings: PydanticBaseSettingsSource,
        env_settings: PydanticBaseSettingsSource,
        dotenv_settings: PydanticBaseSettingsSource,
        file_secret_settings: PydanticBaseSettingsSource,
    ) -> tuple[PydanticBaseSettingsSource, ...]:
        """DATABASE_URL is read from the .env file first, so a stray DATABASE_URL exported in the
        shell can never silently point the app at another database. Everything else keeps the
        usual order (real env vars beat .env). With no .env file (e.g. Vercel) the platform's
        env vars are used, and the test suite (ENVIRONMENT=test) keeps its own DATABASE_URL."""
        if os.environ.get("ENVIRONMENT", "").strip().lower() == "test":
            return init_settings, env_settings, dotenv_settings, file_secret_settings

        class _DotEnvDatabaseUrl(DotEnvSettingsSource):
            def __call__(self) -> dict:
                data = super().__call__()
                return {k: v for k, v in data.items() if k == "database_url"}

        return (
            init_settings,
            _DotEnvDatabaseUrl(settings_cls),
            env_settings,
            dotenv_settings,
            file_secret_settings,
        )

    @field_validator("environment", mode="before")
    @classmethod
    def _env_name(cls, v: object) -> object:
        return v.strip().strip("\"'").lower() if isinstance(v, str) else v

    @field_validator("cors_origins", mode="before")
    @classmethod
    def _parse_origins(cls, v: object) -> object:
        # Accept a JSON list or a plain comma-separated string; drop trailing slashes.
        if isinstance(v, str):
            v = v.strip()
            v = json.loads(v) if v.startswith("[") else v.split(",")
        if isinstance(v, list):
            return [o.strip().strip("\"'").rstrip("/") for o in v if o.strip()]
        return v

    @field_validator("cors_origins")
    @classmethod
    def _no_wildcard(cls, v: list[str]) -> list[str]:
        if "*" in v:
            raise ValueError("Wildcard CORS origin is not allowed")
        return v

    @property
    def show_docs(self) -> bool:
        return self.docs_enabled if self.docs_enabled is not None else not self.is_production

    @property
    def is_production(self) -> bool:
        return self.environment == "production"


@lru_cache
def get_settings() -> Settings:
    return Settings()  # type: ignore[call-arg]
