from functools import lru_cache
from pathlib import Path
from typing import List
from pydantic_settings import BaseSettings, SettingsConfigDict


ROOT_DIR = Path(__file__).resolve().parents[3]
BACKEND_DIR = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=str(ROOT_DIR / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    APP_NAME: str = "DOOMSDAY"
    APP_ENV: str = "development"
    APP_HOST: str = "0.0.0.0"
    APP_PORT: int = 8000
    CORS_ORIGINS: str = "http://localhost:5173,http://127.0.0.1:5173"

    DATABASE_URL: str = "sqlite:///./doomsday_local.db"
    DATABASE_URL_UNPOOLED: str = ""

    MONITORING_INTERFACE: str = ""
    MONITORING_QUEUE_MAXSIZE: int = 2000
    BATCH_INSERT_SIZE: int = 50
    BATCH_FLUSH_INTERVAL_SEC: float = 1.0
    MAX_STORED_EVENTS: int = 25000
    LOW_RESOURCE_MODE: bool = True

    AGENT_AUTH_TOKEN: str = ""

    OPENAI_API_KEY: str = ""
    OPENAI_BASE_URL: str = ""
    OPENAI_MODEL: str = "gpt-4o-mini"

    ARTIFACTS_DIR: Path = BACKEND_DIR / "artifacts"
    DATA_DIR: Path = BACKEND_DIR / "data"

    @property
    def cors_origin_list(self) -> List[str]:
        return [o.strip() for o in self.CORS_ORIGINS.split(",") if o.strip()]

    @property
    def direct_database_url(self) -> str:
        if self.DATABASE_URL_UNPOOLED:
            return self.DATABASE_URL_UNPOOLED
        return self.DATABASE_URL.replace("-pooler.", ".")

    @property
    def is_postgres(self) -> bool:
        return self.DATABASE_URL.startswith("postgres")


@lru_cache
def get_settings() -> Settings:
    settings = Settings()
    settings.ARTIFACTS_DIR.mkdir(parents=True, exist_ok=True)
    settings.DATA_DIR.mkdir(parents=True, exist_ok=True)
    return settings
