from functools import lru_cache

from pydantic import Field, SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(extra="ignore")

    ai_service_token: SecretStr = Field(min_length=16)
    log_level: str = "INFO"


@lru_cache
def get_settings() -> Settings:
    # validated at boot: main.create_app() calls this, so missing/short token aborts startup
    return Settings()  # type: ignore[call-arg]
