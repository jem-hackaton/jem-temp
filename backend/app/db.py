"""Supabase 서버 클라이언트 (secret key 사용 - 서버에서만)."""

from functools import lru_cache

from supabase import Client, create_client

from app.config import get_settings


@lru_cache
def get_db() -> Client:
    s = get_settings()
    if not (s.supabase_url and s.supabase_secret_key):
        raise RuntimeError("SUPABASE_URL / SUPABASE_SECRET_KEY 가 설정되지 않았습니다.")
    return create_client(s.supabase_url, s.supabase_secret_key)
