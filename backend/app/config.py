"""Central, env-driven configuration. Blank env vars fall back to safe defaults."""
from typing import Any

from pydantic import ValidationInfo, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

DEFAULT_CLINIC_ID = "demo-clinic"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    database_url: str = "sqlite:///./medicare.db"
    redis_url: str | None = None
    encryption_key: str = "dev-only-insecure-key-change-me"
    groq_api_key: str | None = None
    groq_model: str = "llama-3.3-70b-versatile"
    mem0_api_key: str | None = None
    cors_origins: str = "*"
    chroma_mode: str = "embedded"  # embedded | http
    chroma_path: str = "./chroma_data"
    chroma_host: str = "localhost"
    chroma_port: int = 8000
    max_upload_bytes: int = 5 * 1024 * 1024
    chat_rate_limit_per_minute: int = 20

    @field_validator("*", mode="before")
    @classmethod
    def _blank_means_default(cls, value: Any, info: ValidationInfo) -> Any:
        """docker-compose passes unset vars as empty strings; treat them as 'not set'."""
        if isinstance(value, str) and value.strip() == "":
            return cls.model_fields[info.field_name].default
        return value

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]


settings = Settings()