"""Playwright E2E가 띄우는 서버. 가짜 로그인 토큰을 받도록 로그인 확인만 건너뛴다. 배포에는 쓰지 않는다."""

from typing import Annotated

from fastapi import Header

import app.jobs.plan as plan
from app.auth import current_user
from app.jobs.store import get_store
from app.main import app
from app.schemas import Card, CardSource, Documents, Plan, Posting, SavedPosting, Spec, Writing

plan.today = lambda: "2026-12-23"  # 예시 공고의 마감일이 지나도 같은 결과가 나오게 한다
USER = "00000000-0000-4000-8000-00000000000a"
MATE = "00000000-0000-4000-8000-00000000000b"  # 크루 테스트에서 토큰 e2e-mate로 로그인하는 사람


def user(authorization: Annotated[str, Header()] = "") -> str:
    return MATE if authorization == "Bearer e2e-mate" else USER


app.dependency_overrides[current_user] = user

store = get_store()
store.put_saved(MATE, SavedPosting(saved_at="2026-12-23", posting=Posting(
    id="mate-a", type="intern", org="예시 가온", title="서버 개발 인턴", deadline="2027-01-20", tags=[], url=None, apply_url=None,
    source="테스트", details={}, custom=True)))
store.put_plan(MATE, Plan(cards=[Card(id="mate-docker", kind="study", title="Docker로 배포해 보기", hours=12, steps=[],
                                      recommended=True, sources=[CardSource(posting_id="mate-a", text="Docker")])]))
store.put_spec(MATE, Spec.model_validate({}).model_copy(update={"name": "실명비공개", "skills": ["Python"]}))
store.put_documents(MATE, "mate-a", Documents(essays={"지원 동기": Writing(text="배포를 직접 해 보며 서버에 관심이 생겼습니다.")}))
