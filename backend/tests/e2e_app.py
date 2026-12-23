"""Playwright E2E가 띄우는 서버. 가짜 로그인 토큰을 받도록 로그인 확인만 건너뛴다. 배포에는 쓰지 않는다."""

import app.jobs.plan as plan
from app.auth import current_user
from app.main import app

plan.today = lambda: "2026-12-23"  # 예시 공고의 마감일이 지나도 같은 결과가 나오게 한다
app.dependency_overrides[current_user] = lambda: "00000000-0000-4000-8000-00000000000a"
