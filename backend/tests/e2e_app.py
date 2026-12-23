"""Playwright E2E가 띄우는 서버. 가짜 로그인 토큰을 받도록 로그인 확인만 건너뛴다. 배포에는 쓰지 않는다."""

from app.auth import current_user
from app.main import app

app.dependency_overrides[current_user] = lambda: "00000000-0000-4000-8000-00000000000a"
