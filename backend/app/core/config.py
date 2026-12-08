import base64
import binascii
from functools import lru_cache
from pathlib import Path
from typing import Annotated

from pydantic import field_validator, model_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict

DEFAULT_SECRET = "change-me-in-production-use-a-long-random-string"
BASE_DIR = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=BASE_DIR / ".env", env_file_encoding="utf-8", extra="ignore")

    APP_NAME: str = "PG Management System"
    APP_VERSION: str = "1.0.0"
    ENVIRONMENT: str = "development"
    DEBUG: bool = False
    API_V1_PREFIX: str = "/api/v1"

    DATABASE_URL: str = "sqlite:///./pg_management.db"

    SECRET_KEY: str = DEFAULT_SECRET
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60
    REFRESH_TOKEN_EXPIRE_DAYS: int = 7

    CORS_ORIGINS: Annotated[list[str], NoDecode] = [
        "http://localhost:5173",
        "http://localhost:3000",
        "http://localhost:8081",
    ]

    LOG_LEVEL: str = "INFO"
    LOG_JSON: bool = False

    FIRST_ADMIN_EMAIL: str = "admin@pgms.com"
    FIRST_ADMIN_PASSWORD: str = "Admin@123"
    FIRST_ADMIN_NAME: str = "Super Admin"

    PUSH_NOTIFICATIONS_ENABLED: bool = True
    EXPO_PUSH_URL: str = "https://exp.host/--/api/v2/push/send"

    DEFAULT_RENT_DUE_DAY: int = 5

    # Self sign-up: tenants register and wait for staff approval
    SIGNUP_ENABLED: bool = True
    AUTH_RATE_LIMIT_PER_MINUTE: int = 10
    SIGNUP_RATE_LIMIT_PER_HOUR: int = 10

    # Identity documents. Keys are Fernet keys; the first encrypts, the rest only decrypt (rotation).
    DOCUMENT_ENCRYPTION_KEYS: Annotated[list[str], NoDecode] = []
    STORAGE_BACKEND: str = "local"
    STORAGE_DIR: str = "storage/documents"
    S3_BUCKET: str = ""
    S3_PREFIX: str = "documents/"
    S3_REGION: str | None = None
    S3_ENDPOINT_URL: str | None = None
    S3_ACCESS_KEY_ID: str | None = None
    S3_SECRET_ACCESS_KEY: str | None = None
    S3_SERVER_SIDE_ENCRYPTION: str = "AES256"
    MAX_UPLOAD_MB: int = 5
    MAX_DOCUMENTS_PER_USER: int = 10
    DOCUMENT_RETENTION_DAYS: int = 90
    DOCUMENT_PURGE_INTERVAL_HOURS: int = 12

    @field_validator("DOCUMENT_ENCRYPTION_KEYS", mode="before")
    @classmethod
    def split_keys(cls, value):
        if isinstance(value, str):
            return [key.strip() for key in value.split(",") if key.strip()]
        return value

    @field_validator("DOCUMENT_ENCRYPTION_KEYS")
    @classmethod
    def validate_fernet_keys(cls, keys: list[str]) -> list[str]:
        for key in keys:
            try:
                if len(base64.urlsafe_b64decode(key.encode())) != 32:
                    raise ValueError
            except (binascii.Error, ValueError):
                raise ValueError(
                    "DOCUMENT_ENCRYPTION_KEYS must contain Fernet keys (generate with `python -m app.cli generate-keys`)"
                ) from None
        return keys

    @field_validator("STORAGE_BACKEND")
    @classmethod
    def validate_storage_backend(cls, value: str) -> str:
        value = value.lower()
        if value not in {"local", "s3"}:
            raise ValueError("STORAGE_BACKEND must be 'local' or 's3'")
        return value

    @field_validator("CORS_ORIGINS", mode="before")
    @classmethod
    def split_origins(cls, value):
        if isinstance(value, str):
            return [origin.strip() for origin in value.split(",") if origin.strip()]
        return value

    @field_validator("DATABASE_URL")
    @classmethod
    def normalize_database_url(cls, value: str) -> str:
        if value.startswith("postgres://"):
            return value.replace("postgres://", "postgresql+psycopg://", 1)
        if value.startswith("postgresql://"):
            return value.replace("postgresql://", "postgresql+psycopg://", 1)
        # Relative SQLite paths resolve against the backend folder, not the shell's working directory.
        prefix = "sqlite:///"
        if value.startswith(prefix) and ":memory:" not in value and not value.startswith("sqlite:////"):
            path = Path(value[len(prefix) :])
            if not path.is_absolute():
                return f"{prefix}{(BASE_DIR / path).resolve().as_posix()}"
        return value

    @model_validator(mode="after")
    def check_production_secrets(self):
        if self.is_production:
            if self.SECRET_KEY == DEFAULT_SECRET:
                raise ValueError("SECRET_KEY must be set to a secure value in production")
            if not self.DOCUMENT_ENCRYPTION_KEYS:
                raise ValueError("DOCUMENT_ENCRYPTION_KEYS must be set in production")
            if self.STORAGE_BACKEND == "s3" and not self.S3_BUCKET:
                raise ValueError("S3_BUCKET is required when STORAGE_BACKEND=s3")
        return self

    @property
    def storage_path(self) -> Path:
        path = Path(self.STORAGE_DIR)
        return path if path.is_absolute() else BASE_DIR / path

    @property
    def max_upload_bytes(self) -> int:
        return self.MAX_UPLOAD_MB * 1024 * 1024

    @property
    def is_production(self) -> bool:
        return self.ENVIRONMENT.lower() == "production"

    @property
    def is_sqlite(self) -> bool:
        return self.DATABASE_URL.startswith("sqlite")


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
