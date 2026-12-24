"""Supabase Auth 로그인 확인. 토큰의 서명을 검증하고 사용자 id(UUID)를 돌려준다."""

import logging
from typing import Annotated

from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from supabase_auth.errors import AuthError, AuthRetryableError

from app.config import get_settings
from app.db import get_db

log = logging.getLogger(__name__)
Bearer = Annotated[HTTPAuthorizationCredentials | None, Depends(HTTPBearer(auto_error=False))]


def current_user(credentials: Bearer) -> str:
    login = HTTPException(401, "로그인이 필요해요. 다시 로그인해 주세요.", headers={"WWW-Authenticate": "Bearer"})
    s = get_settings()
    if credentials is None:
        if s.shared_user_id:
            return s.shared_user_id
        raise login
    if not (s.supabase_url and s.supabase_secret_key):
        raise HTTPException(503, "서버에 로그인 설정이 없어요. (SUPABASE_URL, SUPABASE_SECRET_KEY)")
    try:
        claims = get_db().auth.get_claims(credentials.credentials)["claims"]
    except AuthRetryableError as e:
        log.exception("Supabase Auth 연결 실패")
        raise HTTPException(503, "로그인을 확인하지 못했어요. 잠시 후 다시 시도해 주세요.") from e
    except (AuthError, ValueError) as e:  # 만료, 위조, 형식 오류
        raise login from e
    if claims.get("aud") != "authenticated":
        raise login
    return claims["sub"]


UserId = Annotated[str, Depends(current_user)]
