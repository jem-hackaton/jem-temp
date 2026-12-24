from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic_settings import BaseSettings, SettingsConfigDict

ROOT_DIR = Path(__file__).resolve().parents[2]  # repo root
FIXTURES_DIR = ROOT_DIR / "fixtures"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    llm_provider: Literal["openai", "anthropic"] = "openai"

    openai_api_key: str | None = None
    openai_model: str = "gpt-6-luna"
    openai_tts_model: str = "gpt-4o-mini-tts-2025-12-15"  # 2027-01-06 종료 예정 (ADR 0024)

    anthropic_api_key: str | None = None
    claude_model: str = "claude-opus-5-5"
    claude_effort: Literal["low", "medium", "high", "xhigh", "max"] = "medium"

    demo_mode: Literal["off", "record", "replay"] = "off"
    demo_cache_dir: Path = FIXTURES_DIR / "demo_cache"  # E2E 테스트는 fixtures/e2e_cache 사용

    cors_origins: str = "http://localhost:3000"
    cors_origin_regex: str | None = None

    supabase_url: str | None = None
    supabase_secret_key: str | None = None
    shared_user_id: str | None = None  # 넣으면 로그인하지 않은 요청을 모두 이 사용자로 처리한다 (ADR 0043)

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
