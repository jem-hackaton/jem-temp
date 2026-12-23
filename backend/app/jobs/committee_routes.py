"""모의 채용위원회 API. 오래 걸려서 세 단계로 나누고, 화면이 단계마다 진행 상황을 보여 준다."""

import asyncio

from fastapi import APIRouter, HTTPException

from app.auth import UserId
from app.jobs import committee, plan
from app.jobs.committee import Application, Effect, JudgeRequest, Verdict, WhatIfRequest
from app.jobs.routes import _ai, _get_saved, _load_plan, _require_spec, sync_plan
from app.jobs.store import get_store
from app.schemas import SavedPosting

MAX_BODY = 120_000  # 화면이 보낸 지원서가 이보다 길면 심사하지 않는다 (글자 수)

router = APIRouter(prefix="/api/saved/{posting_id}/committee")


async def _analyzed(user: str, posting_id: str) -> SavedPosting:
    saved = await _get_saved(user, posting_id)
    if saved.analysis is None:
        raise HTTPException(409, "먼저 담은 공고에서 내 스펙과 비교해 주세요.")
    return saved


def _check_size(req: JudgeRequest | WhatIfRequest) -> None:
    if len(req.model_dump_json()) > MAX_BODY:
        raise HTTPException(422, "지원서가 너무 길어요. 처음부터 다시 심사해 주세요.")


@router.post("/pool")
async def make_pool(posting_id: str, user: UserId) -> list[Application]:
    """공고에 맞춰 가상 지원자를 만든다."""
    saved = await _analyzed(user, posting_id)
    await _require_spec(user)
    return await _ai(committee.make_pool(saved))


@router.post("/judge")
async def judge(posting_id: str, req: JudgeRequest, user: UserId) -> Verdict:
    """내 지원서를 섞어 심사하고 토론해 순위를 매긴다."""
    _check_size(req)
    saved = await _analyzed(user, posting_id)
    spec = await _require_spec(user)
    docs = await asyncio.to_thread(get_store().get_documents, user, posting_id)
    return await _ai(committee.judge(saved, committee.my_application(spec, docs), req.applicants))


@router.post("/what-if")
async def what_if(posting_id: str, req: WhatIfRequest, user: UserId) -> list[Effect]:
    """남은 준비(또는 직접 적은 조건)를 하나씩 끝냈다고 보고 다시 심사한다. 시간 대비 효과가 큰 순서다."""
    _check_size(req)
    if sum(r.me for r in req.ranking) != 1 or any(set(r.scores) != set(committee.JUDGES) for r in req.ranking):
        raise HTTPException(422, "심사 결과가 올바르지 않아요. 처음부터 다시 심사해 주세요.")
    saved = await _analyzed(user, posting_id)
    if req.custom:
        scenarios = [req.custom]
    else:
        await sync_plan(user)  # 일정 화면을 아직 열지 않았어도 요건별 준비 카드가 있어야 한다
        scenarios = committee.scenarios_of(plan.build_view(*await _load_plan(user)).cards, posting_id)
    return await _ai(committee.what_if(saved, req.ranking, scenarios)) if scenarios else []
