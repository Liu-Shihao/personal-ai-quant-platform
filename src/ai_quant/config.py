from pathlib import Path

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    app_name: str = Field(default="Personal AI Quant Platform")
    app_env: str = Field(default="local")
    app_host: str = Field(default="127.0.0.1")
    app_port: int = Field(default=8000)
    app_timezone: str = Field(default="Asia/Shanghai")
    startup_sync_if_stale: bool = Field(default=True)
    stale_after_days: int = Field(default=3)

    market: str = Field(default="CN_A")
    default_cash: float = Field(default=100000.0)
    paper_trading: bool = Field(default=True)

    data_root: Path = Field(default=Path("./data"))
    log_level: str = Field(default="INFO")

    broker_provider: str = Field(default="paper")
    broker_api_key: str = Field(default="")
    broker_api_secret: str = Field(default="")
    broker_base_url: str = Field(default="")

    postgres_dsn: str = Field(default="postgresql://localhost:5432/ai_quant")
    stock_data_provider: str = Field(default="akshare")

    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8")


settings = Settings()
