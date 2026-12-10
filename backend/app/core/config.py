from functools import lru_cache
from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict
from pydantic import Field, field_validator

BACKEND_DIR = Path(__file__).resolve().parents[2]
ROOT_DIR = BACKEND_DIR.parent

# Always allowed, even when BACKEND_CORS_ORIGINS is overridden in the hosting dashboard.
PRODUCTION_FRONTEND_ORIGIN = "https://geoground.build-space.workers.dev"


class Settings(BaseSettings):
    PROJECT_NAME: str = "GeoGround API"
    API_V1_PREFIX: str = "/api/v1"
    ENVIRONMENT: str = "development"

    # Google Earth Engine
    GEE_PROJECT_ID: str
    GEE_SERVICE_ACCOUNT_KEY_PATH: str | None = None

    # CORS React
    BACKEND_CORS_ORIGINS: list[str] = [
        "http://localhost:5173",
        "http://127.0.0.1:5173",
    ]

    # Database (PostgreSQL + PostGIS)
    DATABASE_URL: str = Field(
        default="postgresql+psycopg2://geoground:geoground@localhost:5432/geoground",
        description="PostgreSQL + PostGIS connection string",
    )
    DB_ECHO: bool = Field(default=False)
    AUTO_SEED_EMPTY_DB: bool = Field(
        default=True,
        description="Insert the built-in demo hubs on startup when there are no monitored sites",
    )
    PURGE_LEGACY_TEST_SITES: bool = Field(
        default=True,
        description="On startup, delete sites without a session that are not official default seeds",
    )

    # LLM Integration
    GROQ_API_KEY: str | None = None
    LLM_MODEL_GROQ: str = "llama-3.3-70b-versatile"

    GEMINI_API_KEY: str | None = None
    LLM_MODEL_GEMINI: str = "gemini-3.8-flash"
    LLM_TIMEOUT_SECONDS: float = 15.0

    model_config = SettingsConfigDict(
        env_file=(BACKEND_DIR / ".env", ROOT_DIR / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    @property
    def cors_origins(self) -> list[str]:
        """Configured origins plus the production frontend. Browsers send origins without a final slash."""
        origins = [*self.BACKEND_CORS_ORIGINS, PRODUCTION_FRONTEND_ORIGIN]
        return list(dict.fromkeys(origin.strip().rstrip("/") for origin in origins))

    @field_validator("DATABASE_URL")
    @classmethod
    def normalize_db_url(cls, v: str) -> str:
        for prefix in ("postgres://", "postgresql://"):
            if v.startswith(prefix):
                return v.replace(prefix, "postgresql+psycopg2://", 1)
        return v


@lru_cache
def get_settings() -> Settings:
    return Settings()